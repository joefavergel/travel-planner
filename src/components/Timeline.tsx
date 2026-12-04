import { useDroppable } from "@dnd-kit/core";
import { Fragment, useEffect, useRef, useState } from "react";
import { CATS, dayDiff, isDay, KIND_LABEL, newItem, nightsOf, type DayInfo } from "../../shared/trip";
import { ITEM_KINDS, type ItemKind } from "../../shared/types";
import { fmtDur, isTime, money, newId } from "../../shared/util";
import { focusItem, useDayLegs, useSelectedDay, useTripData } from "../api/derived";
import { badgeOf, dayRows, entryKey, legLabel, rowTitle, type Entry } from "../lib/home";
import { arrivesNextDay, dayTotal, flightInfo, layoverAfter, optionsOf } from "../lib/itinerary";
import { useUI } from "../state/ui";
import { ConfirmSpend } from "./Budget";
import { Icon, KIND_ICON } from "./icons";
import { TransportMenu } from "./TransportMenu";

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Width of the activity sheet, which covers the right of the map on the two-column layout. */
const SHEET_W = 460;

/** Pixels of the map the sheet will hide (0 on the stacked layout, where the sheet is full screen). */
function sheetPad() {
  if (!window.matchMedia("(min-width: 861px)").matches) return 0;
  const w = document.querySelector(".mapwrap")?.clientWidth ?? 0;
  return Math.min(SHEET_W, Math.max(0, w - 160));
}

export function Timeline({ scrollRef }: { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const data = useTripData();
  const day = useSelectedDay();
  const selN = useUI((s) => s.selN);
  const root = useRef<HTMLDivElement>(null);

  // A new day starts at the top.
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [day, scrollRef]);

  // If the selection came from the map, scroll the row into view.
  useEffect(() => {
    const { sel, selFrom } = useUI.getState();
    if (!sel || selFrom !== "map") return;
    requestAnimationFrame(() => {
      const row = root.current?.querySelector(`.row[data-id="${CSS.escape(sel)}"]`);
      row?.scrollIntoView({ block: "nearest", behavior: reduceMotion() ? "auto" : "smooth" });
    });
  }, [selN]);

  return (
    <div ref={root} onMouseLeave={() => useUI.getState().setHot(null)}>
      <DaySection d={data.day(day)} rows={dayRows(data.list, day)} />
    </div>
  );
}

const KIND_HINT: Record<ItemKind, string> = {
  flight: "Ida, regreso o escala",
  hotel: "Llegada y salida del hospedaje",
  act: "Playa, comida, tour… lo que quieran",
};

/** The day's «Agregar» button with the three kinds: flight, hotel and activity. */
function AddMenu({ day }: { day: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        ref.current?.querySelector<HTMLButtonElement>(".add")?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  const add = (k: ItemKind) => {
    setOpen(false);
    useUI.getState().openEditor(newItem(k, day, newId(), Date.now()), true);
  };
  return (
    <div className="addwrap" ref={ref}>
      <button type="button" className="add" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon name="plus" />
        Agregar
      </button>
      {open ? (
        <div className="addmenu" role="menu" aria-label="Qué agregar">
          {ITEM_KINDS.map((k, i) => (
            <button key={k} type="button" role="menuitem" autoFocus={i === 0} onClick={() => add(k)}>
              <Icon name={KIND_ICON[k]} className="" />
              <span>
                <b>{KIND_LABEL[k]}</b>
                <small>{KIND_HINT[k]}</small>
              </span>
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function DaySection({ d, rows }: { d: DayInfo; rows: Entry[] }) {
  const { setNodeRef, isOver } = useDroppable({ id: "daysec:" + d.d, data: { day: d.d } });
  const { legs, routes } = useDayLegs(d.d);
  // Leg rows: only legs with a mode and a route found.
  const legRows = legs.flatMap((l, i) => {
    const r = routes?.[i];
    return l.mode && r ? [{ after: l.after, text: legLabel(r, l.mode) }] : [];
  });
  const keys = new Set(rows.map(entryKey));
  const legsAfter = (key: string) => legRows.filter((l) => l.after === key).map((l, i) => <LegRow key={key + ":leg" + i} text={l.text} />);
  return (
    <section ref={setNodeRef} className={"day" + (isOver ? " drop" : "")} id={"day-" + d.d} style={{ ["--day" as string]: d.c }}>
      <header>
        <span className="dnum">{d.n}</span>
        <div className="dmeta">
          <span className="dow">{d.long}</span>
          <span className="dtag">{d.tag}</span>
        </div>
        <TransportMenu day={d.d} />
        <AddMenu day={d.d} />
      </header>
      <div className="rows">
        {/* A leg whose start row is not on this day (a flight that lands after midnight) goes first. */}
        {legRows.filter((l) => !keys.has(l.after)).map((l, i) => (
          <LegRow key={"pre:leg" + i} text={l.text} />
        ))}
        {rows.length ? (
          rows.map((e) => (
            <Fragment key={entryKey(e)}>
              <Row e={e} />
              {legsAfter(entryKey(e))}
            </Fragment>
          ))
        ) : (
          <p className="empty">Nada planeado todavía. Arrastra aquí un sitio guardado.</p>
        )}
      </div>
      <DayTotal day={d.d} />
    </section>
  );
}

function LegRow({ text }: { text: React.ReactNode }) {
  return (
    <div className="leg">
      <span />
      <span className="ring" />
      <span>{text}</span>
    </div>
  );
}

/** End of the day: the budget, or the spending from the day itself on (in red while something is unconfirmed). */
function DayTotal({ day }: { day: string }) {
  const { list } = useTripData();
  const t = dayTotal(list, day);
  if (!t) return null;
  return (
    <footer className={"dtotal" + (t.pending ? " pending" : "")}>
      <span>{t.past ? (t.pending ? "Gastado (por confirmar)" : "Gastado") : "Presupuesto del día"}</span>
      <b>{money(t.amount)}</b>
    </footer>
  );
}

/** Pre-label, subline and times of a row (see the rows table of the phase 1 spec). */
function useRowText(e: Entry) {
  const data = useTripData();
  const { it } = e;
  const when = (d: string) => `${data.day(d).long} ${data.day(d).n}`;
  const t = (x: string) => (isTime(x) ? x : "—");
  if (it.kind === "flight") {
    const fi = flightInfo(it);
    return {
      pre: "",
      sub: fi?.dur && fi.dur > 0 ? "En el aire " + fmtDur(fi.dur) : "",
      time: t(it.time),
      end: isTime(it.end) ? it.end + (arrivesNextDay(it) ? " (+1)" : "") : "",
    };
  }
  if (it.kind === "hotel") {
    if (e.out) return { pre: "Salida", sub: `Check-out · llegaron el ${when(it.day)}`, time: t(it.end), end: "" };
    const n = nightsOf(it);
    const leave = isDay(it.endDay) ? ` · salen el ${when(it.endDay)}${isTime(it.end) ? " a las " + it.end : ""}` : "";
    return { pre: "Llegada", sub: `${n} ${n === 1 ? "noche" : "noches"}${leave}`, time: t(it.time), end: "" };
  }
  if (e.cont) {
    const last = e.cont === it.endDay;
    return {
      pre: last ? "Termina" : "Continúa",
      sub: last ? `Empezó el ${when(it.day)}` : `Día ${dayDiff(it.day, e.cont) + 1} de ${dayDiff(it.day, it.endDay) + 1} · empezó el ${when(it.day)}`,
      time: last ? t(it.end) : "—",
      end: "",
    };
  }
  const p = it.placeId ? data.places.get(it.placeId) : undefined;
  const multi = isDay(it.endDay);
  const span = multi ? `${dayDiff(it.day, it.endDay) + 1} días · hasta el ${when(it.endDay)}${isTime(it.end) ? " a las " + it.end : ""}` : "";
  const where = p ? p.name : optionsOf(it, data.places).length ? "Por decidir" : "";
  return {
    pre: "",
    sub: [where, span].filter(Boolean).join(" · "),
    approx: !!p?.approx,
    time: t(it.time),
    end: !multi && isTime(it.end) ? it.end : "",
  };
}

function Row({ e }: { e: Entry }) {
  const data = useTripData();
  const { it } = e;
  const sel = useUI((s) => s.sel === it.id);
  const hot = useUI((s) => s.hot === it.id);
  const sheetOpen = useUI((s) => s.sheetId === it.id);
  const [confirming, setConfirming] = useState(false);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const text = useRowText(e);
  if (it.kind === "flight" && !flightInfo(it)) return null;
  const title = rowTitle(it, data.places);
  const badge = badgeOf(e, data.nums, data.places);
  // The row that carries the amounts: a flight, a hotel's check-in, an activity's first day.
  const main = !e.out && !e.cont;
  const canConfirm = main && !!it.cost && it.cost > 0 && it.spent == null;
  const chips: React.ReactNode[] = [];
  if (main && it.kind === "act" && CATS[it.cat]) chips.push(<span key="c" className="chip">{CATS[it.cat]}</span>);
  if (main && it.spent != null)
    chips.push(
      <span key="$" className="chip spent">
        Gastado {money(it.spent)}
      </span>,
    );
  else if (main && it.cost)
    chips.push(
      <span key="$" className="chip">
        Presupuesto {money(it.cost)}
      </span>,
    );
  if (main && it.kind === "act")
    for (const o of optionsOf(it, data.places))
      if (!o.chosen)
        chips.push(
          <span key={"o" + o.p.id} className="chip opt">
            {o.letter} {o.p.name}
          </span>,
        );

  const open = () => {
    const ui = useUI.getState();
    ui.select(it.id, "list");
    focusItem(data, it.id, sheetPad());
    ui.openSheet(it.id);
  };
  const doneConfirm = () => {
    setConfirming(false);
    confirmRef.current?.focus();
  };

  return (
    <>
      <div className={"row" + (hot ? " hot" : "") + (sel ? " sel" : "")} data-id={it.id} onMouseEnter={() => useUI.getState().setHot(it.id)}>
        <div className="t">
          {text.time}
          {text.end ? <small>{text.end}</small> : null}
        </div>
        <div className="rail">
          <span className={"badge" + (badge.filled ? "" : " hollow") + (badge.approx ? " approx" : "")}>
            {badge.icon ? <Icon name={badge.icon} className="" /> : badge.text}
          </span>
        </div>
        <div className="content">
          <button type="button" className="open" aria-expanded={sheetOpen} onClick={open}>
            <span className="tl">
              {text.pre ? <span className="pre">{text.pre}</span> : null}
              <b>{title}</b>
            </span>
            {text.sub ? (
              <span className="sub">
                {text.sub}
                {text.approx ? (
                  <span className="tagx" title="Ubicación aproximada: ábrela y arrastra el pin para ajustarla">
                    aprox.
                  </span>
                ) : null}
              </span>
            ) : null}
            {chips.length ? <span className="chips">{chips}</span> : null}
          </button>
          {confirming ? <ConfirmSpend it={it} onDone={doneConfirm} /> : null}
        </div>
        <div className="acts">
          <button type="button" className="edit" aria-label={"Editar " + title} onClick={() => useUI.getState().openEditor({ ...it }, false)}>
            <Icon name="edit" />
          </button>
          {canConfirm ? (
            <button
              ref={confirmRef}
              type="button"
              className="edit ok"
              aria-label={"Confirmar gasto de " + title}
              title="Confirmar gasto"
              aria-expanded={confirming}
              onClick={() => setConfirming((c) => !c)}
            >
              <Icon name="check" />
            </button>
          ) : null}
        </div>
      </div>
      {it.kind === "flight" ? <Layover e={e} /> : null}
    </>
  );
}

/** Layover after a flight: the next flight leaving from the arrival airport. */
function Layover({ e }: { e: Entry }) {
  const { list, day } = useTripData();
  const fi = flightInfo(e.it);
  const lay = layoverAfter(e.it, list);
  if (!fi || !lay) return null;
  return (
    <LegRow
      text={
        <>
          Escala en {fi.b.city} de <b>{fmtDur(lay.m)}</b>
          {lay.overnight ? `: pasan la noche en el aeropuerto y salen a las ${lay.next.time} del ${day(lay.next.day).long}` : ""}
        </>
      }
    />
  );
}
