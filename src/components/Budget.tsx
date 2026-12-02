import { useEffect, useRef, useState } from "react";
import { ITEM_KINDS, type Item, type ItemKind } from "../../shared/types";
import { money, num } from "../../shared/util";
import { useTripActions } from "../api/actions";
import { useTripData } from "../api/derived";
import { budgetOf, type Budget } from "../lib/itinerary";
import { useUI } from "../state/ui";
import { Icon, KIND_ICON } from "./icons";

/** Typed amount: an integer ≥ 0, or null if empty or not a number. */
const amount = (v: string) => {
  const n = num(v);
  return n != null && n >= 0 ? Math.round(n) : null;
};

/** Inline field to type an amount. Enter saves, Escape cancels. */
function AmountForm({
  label,
  initial,
  submit,
  onSave,
  onCancel,
  onClear,
}: {
  label: string;
  initial: number | null;
  submit: string;
  onSave: (n: number | null) => void;
  onCancel: () => void;
  onClear?: () => void;
}) {
  const [v, setV] = useState(initial == null ? "" : String(initial));
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    ref.current?.focus();
    ref.current?.select();
  }, []);
  return (
    <form
      className="amt"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSave(amount(v));
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCancel();
      }}
    >
      <span className="cur">$</span>
      <input ref={ref} type="number" min={0} step={1000} inputMode="numeric" aria-label={label} value={v} onChange={(e) => setV(e.target.value)} />
      <button type="submit" className="btn small primary">
        {submit}
      </button>
      {onClear ? (
        <button type="button" className="btn small" onClick={onClear}>
          Quitar
        </button>
      ) : null}
      <button type="button" className="edit" aria-label="Cancelar" onClick={onCancel}>
        <Icon name="close" />
      </button>
    </form>
  );
}

/** Confirms an unconfirmed budget as spend: the amount comes prefilled with the budget. */
export function ConfirmSpend({ it, onDone }: { it: Item; onDone: () => void }) {
  const { setMoney } = useTripActions();
  return (
    <AmountForm
      label="Gasto real en pesos"
      initial={it.spent ?? it.cost}
      submit="Confirmar"
      onSave={(n) => {
        setMoney(it.id, { spent: n });
        onDone();
      }}
      onCancel={onDone}
    />
  );
}

type Editing = "cost" | "spent" | null;

const KIND_PLURAL: Record<ItemKind, string> = { flight: "Vuelos", hotel: "Hoteles", act: "Actividades" };

/**
 * An item's budget and spend, editable in place.
 * With an unconfirmed budget, «Confirmar gasto» opens the (prefilled) amount to adjust it and save it as spend.
 */
export function MoneyChips({ it, full = false }: { it: Item; full?: boolean }) {
  const { setMoney } = useTripActions();
  const [editing, setEditing] = useState<Editing>(null);
  const close = () => setEditing(null);

  if (editing === "cost")
    return (
      <AmountForm
        label="Presupuesto en pesos"
        initial={it.cost}
        submit="Guardar"
        onSave={(n) => {
          setMoney(it.id, { cost: n || null });
          close();
        }}
        onClear={it.cost != null ? () => (setMoney(it.id, { cost: null }), close()) : undefined}
        onCancel={close}
      />
    );
  if (editing === "spent")
    return (
      <AmountForm
        label="Gasto real en pesos"
        initial={it.spent ?? it.cost}
        submit={it.spent == null ? "Confirmar" : "Guardar"}
        onSave={(n) => {
          setMoney(it.id, { spent: n });
          close();
        }}
        onClear={it.spent != null ? () => (setMoney(it.id, { spent: null }), close()) : undefined}
        onCancel={close}
      />
    );

  const out: React.ReactNode[] = [];
  const confirmed = it.spent != null;
  if (it.cost && (!confirmed || full || it.cost !== it.spent))
    out.push(
      <button key="b" type="button" className={"chip money" + (confirmed && it.cost !== it.spent ? " was" : "")} title="Editar presupuesto" onClick={() => setEditing("cost")}>
        {confirmed ? "Presup. " : "Presupuesto "}
        {money(it.cost)}
      </button>,
    );
  else if (full)
    out.push(
      <button key="b" type="button" className="chip money add" onClick={() => setEditing("cost")}>
        + Presupuesto
      </button>,
    );
  if (confirmed)
    out.push(
      <button key="s" type="button" className={"chip money spent" + (it.cost && it.spent! > it.cost ? " over" : "")} title="Editar gasto" onClick={() => setEditing("spent")}>
        <Icon name="check" className="" />
        Gastado {money(it.spent!)}
      </button>,
    );
  else if (it.cost)
    out.push(
      <button key="s" type="button" className="chip money confirm" onClick={() => setEditing("spent")}>
        <Icon name="check" className="" />
        Confirmar gasto
      </button>,
    );
  else if (full)
    out.push(
      <button key="s" type="button" className="chip money add" onClick={() => setEditing("spent")}>
        + Gasto
      </button>,
    );
  return <>{out}</>;
}

/** Difference between the projected spend and the budget. */
function diffText(b: Budget) {
  const d = b.budget - b.projected;
  if (!b.budget || !d) return null;
  return d > 0 ? (
    <>
      <b>{money(d)}</b> por debajo del presupuesto
    </>
  ) : (
    <>
      <b className="over">{money(-d)}</b> por encima del presupuesto
    </>
  );
}

/** «Presupuesto» tab: trip totals, by kind, and what is still to be confirmed. */
export function BudgetPanel() {
  const { list } = useTripData();
  const total = budgetOf(list);
  const scale = Math.max(total.budget, total.projected) || 1;
  const pending = list.filter((it) => it.cost && it.spent == null);
  const done = list.filter((it) => it.spent != null);
  const none = list.filter((it) => !it.cost && it.spent == null);
  const diff = diffText(total);

  return (
    <div className="budget">
      <div className="bsum">
        <div>
          <small>Presupuesto</small>
          <b>{money(total.budget)}</b>
        </div>
        <div>
          <small>Gastado</small>
          <b>{money(total.spent)}</b>
        </div>
        <div>
          <small>Por confirmar</small>
          <b>{money(total.pending)}</b>
        </div>
      </div>
      <div className="bbar" aria-hidden="true">
        <span className="s" style={{ width: (100 * total.spent) / scale + "%" }} />
        <span className="p" style={{ width: (100 * total.pending) / scale + "%" }} />
        {total.budget && total.projected > total.budget ? <i style={{ left: (100 * total.budget) / scale + "%" }} /> : null}
      </div>
      {total.budget || total.spent ? (
        <p className="hint">
          Si lo pendiente cuesta lo presupuestado, el viaje sale en <b>{money(total.projected)}</b>
          {diff ? <>: {diff}</> : null}.
        </p>
      ) : (
        <p className="hint">Agrega el presupuesto de vuelos, hoteles y actividades aquí abajo o al editarlos. Luego confírmalo como gasto cuando paguen.</p>
      )}

      <table className="bkinds">
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">Presupuesto</th>
            <th scope="col">Gastado</th>
            <th scope="col">Por confirmar</th>
          </tr>
        </thead>
        <tbody>
          {ITEM_KINDS.map((k) => {
            const b = budgetOf(list.filter((it) => it.kind === k));
            return (
              <tr key={k}>
                <th scope="row">
                  <Icon name={KIND_ICON[k]} />
                  {KIND_PLURAL[k]}
                </th>
                <td>{money(b.budget)}</td>
                <td>{money(b.spent)}</td>
                <td>{money(b.pending)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <BudgetGroup title="Por confirmar" items={pending} empty="No hay presupuesto pendiente por confirmar." />
      <BudgetGroup title="Confirmados" items={done} />
      <BudgetGroup title="Sin presupuesto" items={none} />
    </div>
  );
}

function BudgetGroup({ title, items, empty }: { title: string; items: Item[]; empty?: string }) {
  if (!items.length && !empty) return null;
  return (
    <section className="bgroup">
      <h3>
        {title} <span className="count">{items.length}</span>
      </h3>
      {items.length ? items.map((it) => <BudgetRow key={it.id} it={it} />) : <p className="hint">{empty}</p>}
    </section>
  );
}

function BudgetRow({ it }: { it: Item }) {
  const { day } = useTripData();
  const d = day(it.day);
  return (
    <div className="brow" style={{ ["--day" as string]: d.c }}>
      <span className="bic">
        <Icon name={KIND_ICON[it.kind]} className="" />
      </span>
      <button type="button" className="btitle" title="Abrir para editar" onClick={() => useUI.getState().openEditor({ ...it }, false)}>
        <b>{it.title || (it.kind === "flight" ? `Vuelo ${it.from} → ${it.to}` : "Sin título")}</b>
        <small>
          {d.dow} {d.n} de {d.month}
        </small>
      </button>
      <div className="chips">
        <MoneyChips it={it} full />
      </div>
    </div>
  );
}
