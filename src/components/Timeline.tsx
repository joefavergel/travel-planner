import { useDroppable } from "@dnd-kit/core";
import { useEffect, useRef, useState } from "react";
import { CATS, continuesOn, dayDiff, isDay, KIND_LABEL, newItem, nightsOf, type DayInfo } from "../../shared/trip";
import { ITEM_KINDS, type Item, type ItemKind } from "../../shared/types";
import { fmtDur, isTime, money, newId, safeUrl } from "../../shared/util";
import { focusItem, useTripData } from "../api/derived";
import { arrivesNextDay, dayTotal, flightInfo, layoverAfter, optionsOf } from "../lib/itinerary";
import { useUI } from "../state/ui";
import { MoneyChips } from "./Budget";
import { Icon, KIND_ICON } from "./icons";
import { savedToCandidate } from "./PlaceSearch";
import { TransportMenu } from "./TransportMenu";

const reduceMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function Timeline({ scrollRef }: { scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const data = useTripData();
  const scrollDay = useUI((s) => s.scrollDay);
  const selN = useUI((s) => s.selN);
  const root = useRef<HTMLDivElement>(null);

  // Ir a un día desde la barra de días.
  useEffect(() => {
    if (!scrollDay) return;
    const sec = document.getElementById("day-" + scrollDay.day);
    const sc = scrollRef.current;
    if (sec && sc) sc.scrollTo({ top: sec.offsetTop - sc.offsetTop, behavior: reduceMotion() ? "auto" : "smooth" });
  }, [scrollDay, scrollRef]);

  // Si la selección vino del mapa, traer la fila a la vista.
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
      {data.days.map((d) => (
        <DaySection key={d.d} d={d} rows={dayRows(data.list, d.d)} />
      ))}
    </div>
  );
}

/**
 * Una fila del día. Los hoteles aparecen dos veces: al llegar (check-in) y al salir (check-out).
 * Las actividades de varios días aparecen completas el día que empiezan y como continuación los demás.
 */
interface Entry {
  it: Item;
  out?: boolean;
  /** Día en que se muestra la continuación de una actividad de varios días. */
  cont?: string;
}

/**
 * Filas de un día en orden de hora; la salida de un hotel se ordena por su hora de check-out.
 * La continuación de una actividad va al principio, salvo el último día, que va por su hora final.
 */
function dayRows(list: Item[], day: string): Entry[] {
  const key = (e: Entry) => {
    if (e.cont) return e.cont === e.it.endDay && isTime(e.it.end) ? e.it.end : "00:00";
    const t = e.out ? e.it.end : e.it.time;
    return isTime(t) ? t : "99:99";
  };
  const rows: Entry[] = [
    ...list.filter((it) => it.day === day).map((it) => ({ it })),
    ...list.filter((it) => it.kind === "hotel" && it.endDay === day).map((it) => ({ it, out: true })),
    ...list.filter((it) => continuesOn(it, day)).map((it) => ({ it, cont: day })),
  ];
  return rows.sort((a, b) => key(a).localeCompare(key(b)));
}

const KIND_HINT: Record<ItemKind, string> = {
  flight: "Ida, regreso o escala",
  hotel: "Llegada y salida del hospedaje",
  act: "Playa, comida, tour… lo que quieran",
};

/** Botón «Agregar» del día con los tres tipos: vuelo, hotel y actividad. */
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
  const data = useTripData();
  const { setNodeRef, isOver } = useDroppable({ id: "daysec:" + d.d, data: { day: d.d } });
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
        {rows.length ? (
          rows.map(({ it, out, cont }) =>
            it.kind === "flight" ? (
              <FlightRow key={it.id} it={it} list={data.list} />
            ) : it.kind === "hotel" ? (
              <HotelRow key={it.id + (out ? ":out" : ":in")} it={it} out={out} />
            ) : cont ? (
              <ActivityContRow key={it.id + ":cont"} it={it} day={cont} />
            ) : (
              <ActivityRow key={it.id} it={it} />
            ),
          )
        ) : (
          <p className="empty">Nada planeado todavía. Arrastra aquí un sitio guardado.</p>
        )}
      </div>
      <DayTotal day={d.d} />
    </section>
  );
}

/** End of the day: the budget, or the spending from the day itself on (in red while something is unconfirmed). */
function DayTotal({ day }: { day: string }) {
  const { list } = useTripData();
  const t = dayTotal(list, day);
  if (!t) return null;
  return (
    <footer className={"dtotal" + (t.pending ? " pending" : "")}>
      <span>{t.past ? (t.pending ? "Gastado (por confirmar)" : "Gastado") : "Presupuesto"}</span>
      <b>{money(t.amount)}</b>
    </footer>
  );
}

function useRowProps(it: Item) {
  const data = useTripData();
  const sel = useUI((s) => s.sel === it.id);
  const hot = useUI((s) => s.hot === it.id);
  const choose = () => {
    useUI.getState().select(it.id, "list");
    focusItem(data, it.id);
  };
  return {
    sel,
    props: {
      "data-id": it.id,
      tabIndex: 0,
      onClick: (e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest("a,button,input,form")) return;
        choose();
      },
      onKeyDown: (e: React.KeyboardEvent) => {
        if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) {
          e.preventDefault();
          choose();
        }
      },
      onMouseEnter: () => useUI.getState().setHot(it.id),
      className: (hot ? " hot" : "") + (sel ? " sel" : ""),
    },
  };
}

function EditButton({ it }: { it: Item }) {
  return (
    <button type="button" className="edit" aria-label={"Editar " + (it.title || "actividad")} onClick={() => useUI.getState().openEditor({ ...it }, false)}>
      <Icon name="edit" />
    </button>
  );
}

function Chips({ it }: { it: Item }) {
  const out: React.ReactNode[] = [];
  if (it.kind === "act" && CATS[it.cat]) out.push(<span className="chip" key="c">{CATS[it.cat]}</span>);
  if (it.cost || it.spent != null) out.push(<MoneyChips key="$" it={it} />);
  if (it.ref) out.push(<span className="chip" key="r">Reserva {it.ref}</span>);
  if (it.phone) out.push(<span className="chip" key="t">Tel. {it.phone}</span>);
  const u = safeUrl(it.link);
  if (u)
    out.push(
      <span className="chip" key="l">
        <a href={u} target="_blank" rel="noopener noreferrer">
          Abrir enlace
        </a>
      </span>,
    );
  return out.length ? <div className="chips">{out}</div> : null;
}

function FlightRow({ it, list }: { it: Item; list: Item[] }) {
  const { day } = useTripData();
  const { props } = useRowProps(it);
  const fi = flightInfo(it);
  if (!fi) return null;
  const lay = layoverAfter(it, list);
  return (
    <>
      <article {...props} className={"row flight" + props.className}>
        <div className="t">{isTime(it.time) ? it.time : "—"}</div>
        <div className="badge">
          <Icon name="plane" className="" />
        </div>
        <div className="body">
          <div className="strip">
            <span className="code">
              {it.from}
              <span className="city">
                {fi.a.city} · {it.time}
              </span>
            </span>
            <span className="wire">
              <Icon name="plane" className="" />
            </span>
            <span className="code">
              {it.to}
              <span className="city">
                {fi.b.city} · {it.end}
                {arrivesNextDay(it) ? " (+1)" : ""}
              </span>
            </span>
          </div>
          <p className="where">
            {fi.dur != null && fi.dur > 0 ? "En el aire " + fmtDur(fi.dur) : "Vuelo"}
            {it.airline ? " · " + it.airline : ""}
          </p>
          <Chips it={it} />
          {it.notes ? <p className="notes">{it.notes}</p> : null}
        </div>
        <EditButton it={it} />
      </article>
      {lay ? (
        <div className="lay">
          <span />
          <span className="dot" />
          <span>
            Escala en {fi.b.city} de <b>{fmtDur(lay.m)}</b>
            {lay.overnight ? `: pasan la noche en el aeropuerto y salen a las ${lay.next.time} del ${day(lay.next.day).long}` : ""}
          </span>
        </div>
      ) : null}
    </>
  );
}

function HotelRow({ it, out }: { it: Item; out?: boolean }) {
  const data = useTripData();
  const { props } = useRowProps(it);
  const p = it.placeId ? data.places.get(it.placeId) : undefined;
  const n = nightsOf(it);
  const t = out ? it.end : it.time;
  const other = data.day(out ? it.day : it.endDay);
  return (
    <article {...props} className={"row hotel" + (out ? " out" : "") + props.className}>
      <div className="t">{isTime(t) ? t : "—"}</div>
      <div className={"badge" + (out ? " noplace" : "")}>
        <Icon name="bed" className="" />
      </div>
      <div className="body">
        <h3>
          <span className="phase">{out ? "Salida" : "Llegada"}</span> {it.title || p?.name || "Hotel"}
        </h3>
        <p className="where">
          {out
            ? `Check-out${isTime(it.end) ? " a las " + it.end : ""} · llegaron el ${other.long} ${other.n}`
            : `${n} ${n === 1 ? "noche" : "noches"} · salen el ${other.long} ${other.n}${isTime(it.end) ? " a las " + it.end : ""}`}
        </p>
        {!out && p && p.name !== it.title ? (
          <p className="where">
            <Icon name="pin" className="" />
            <span>{p.name}</span>
          </p>
        ) : null}
        {out ? null : (
          <>
            <Chips it={it} />
            {it.notes ? <p className="notes">{it.notes}</p> : null}
          </>
        )}
      </div>
      <EditButton it={it} />
    </article>
  );
}

function ActivityRow({ it }: { it: Item }) {
  const data = useTripData();
  const { props } = useRowProps(it);
  const p = it.placeId ? data.places.get(it.placeId) : undefined;
  const opts = optionsOf(it, data.places);
  const last = isDay(it.endDay) ? data.day(it.endDay) : null;
  return (
    <article {...props} className={"row act" + props.className}>
      <div className="t">
        {isTime(it.time) ? it.time : "—"}
        {last ? <small>{dayDiff(it.day, it.endDay) + 1} días</small> : isTime(it.end) ? <small>a {it.end}</small> : null}
      </div>
      {p ? (
        <div className={"badge" + (p.approx ? " approx" : "")}>{data.nums[it.id]}</div>
      ) : opts.length ? (
        <div className="badge noplace" title={`${opts.length} opciones, falta elegir`}>
          ?
        </div>
      ) : (
        <div className="badge noplace" title="Sin ubicación en el mapa">
          ·
        </div>
      )}
      <div className="body">
        <h3>{it.title || "Sin título"}</h3>
        {last ? (
          <p className="where">
            Hasta el {last.long} {last.n}
            {isTime(it.end) ? " a las " + it.end : ""}
          </p>
        ) : null}
        {p ? (
          <p className="where">
            <Icon name="pin" className="" />
            <span>{p.name}</span>
            {p.approx ? (
              <span className="tagx" title="Ubicación aproximada: ábrela y arrastra el pin para ajustarla">
                aprox.
              </span>
            ) : null}
          </p>
        ) : null}
        {opts.length ? (
          <div className="opts">
            <span className="optl">{p ? "Otras opciones" : "Por decidir"}</span>
            {opts.map((o) => (
              <button
                key={o.p.id}
                type="button"
                className={"opt" + (o.chosen ? " chosen" : "")}
                title={o.chosen ? "Elegido" : "Ver en el mapa"}
                onClick={() => {
                  const ui = useUI.getState();
                  ui.select(it.id, "list");
                  ui.setCandidate(savedToCandidate(o.p));
                  ui.focus({ kind: "point", lat: o.p.lat, lng: o.p.lng, zoom: 15 });
                }}
              >
                <i>{o.chosen ? "✓" : o.letter}</i>
                {o.p.name}
              </button>
            ))}
          </div>
        ) : null}
        <Chips it={it} />
        {it.notes ? <p className="notes">{it.notes}</p> : null}
      </div>
      <EditButton it={it} />
    </article>
  );
}

/** Continuación de una actividad de varios días (del segundo día al último). */
function ActivityContRow({ it, day }: { it: Item; day: string }) {
  const data = useTripData();
  const { props } = useRowProps(it);
  const p = it.placeId ? data.places.get(it.placeId) : undefined;
  const isLast = day === it.endDay;
  const start = data.day(it.day);
  const last = data.day(it.endDay);
  return (
    <article {...props} className={"row act cont" + props.className}>
      <div className="t">{isLast && isTime(it.end) ? it.end : "—"}</div>
      <div className="badge noplace">{p ? data.nums[it.id] : "·"}</div>
      <div className="body">
        <h3>
          <span className="phase">
            {isLast ? "Termina" : `Día ${dayDiff(it.day, day) + 1} de ${dayDiff(it.day, it.endDay) + 1}`}
          </span>{" "}
          {it.title || "Sin título"}
        </h3>
        <p className="where">
          {isLast
            ? `${isTime(it.end) ? "Termina a las " + it.end : "Último día"} · empezó el ${start.long} ${start.n}`
            : `Empezó el ${start.long} ${start.n} · termina el ${last.long} ${last.n}`}
        </p>
      </div>
      <EditButton it={it} />
    </article>
  );
}
