import { useEffect, useRef, useState } from "react";
import { addDays, AIR, airport, CATS, dayDiff, isDay, itemDays, KIND_LABEL, MAX_TRIP_DAYS, newItem, nightsOf, spanOf } from "../../shared/trip";
import { CAT_KEYS, ITEM_KINDS, type AirportCode, type Item, type ItemKind } from "../../shared/types";
import { isTime, num, safeUrl } from "../../shared/util";
import { useTripActions } from "../api/actions";
import { useTripData } from "../api/derived";
import { mapsLink } from "../lib/geo";
import { arrivesNextDay, optionsOf } from "../lib/itinerary";
import { useUI } from "../state/ui";
import { Icon, KIND_ICON } from "./icons";
import { PlaceSearch } from "./PlaceSearch";

/** Date field with the browser's calendar; it opens when any part of the field is tapped. */
function DateInput({
  id,
  value,
  onChange,
  inputRef,
  min = "2000-01-01",
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  inputRef?: React.Ref<HTMLInputElement>;
  min?: string;
}) {
  return (
    <input
      ref={inputRef}
      type="date"
      id={id}
      min={min}
      max="2100-12-31"
      required
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onClick={(e) => {
        try {
          e.currentTarget.showPicker?.();
        } catch {
          /* some browsers don't allow it; the calendar icon remains */
        }
      }}
    />
  );
}

const NEW_TITLE: Record<ItemKind, string> = { flight: "Nuevo vuelo", hotel: "Nuevo hotel", act: "Nueva actividad" };

/** Flight, hotel or activity editor (formerly openEditor/saveEditor/drawPlaceBox). */
export function EditorDrawer() {
  const editor = useUI((s) => s.editor);
  if (!editor) return null;
  return <EditorForm key={editor.item.id} />;
}

function EditorForm() {
  const { item: draft, isNew, moved } = useUI((s) => s.editor!);
  const ui = useUI.getState();
  const data = useTripData();
  const act = useTripActions();
  const fl = draft.kind === "flight",
    ht = draft.kind === "hotel",
    ac = draft.kind === "act";
  const place = draft.placeId ? data.places.get(draft.placeId) : undefined;
  const [placeName, setPlaceName] = useState(place?.name ?? "");
  const [armed, setArmed] = useState(false);
  const [titleHint, setTitleHint] = useState(false);
  const [dateErr, setDateErr] = useState("");
  const titleRef = useRef<HTMLInputElement>(null);
  const dateRef = useRef<HTMLInputElement>(null);
  const endDateRef = useRef<HTMLInputElement>(null);
  const nights = nightsOf(draft);
  /** Multi-day activity: it has an end day. By default it lasts a single day (times only). */
  const [multiOn, setMultiOn] = useState(!!draft.endDay);
  const multi = ac && multiOn;
  const actDays = multi && isDay(draft.day) && isDay(draft.endDay) ? dayDiff(draft.day, draft.endDay) + 1 : 0;
  const day = data.day(draft.day);
  const opts = optionsOf(draft, data.places);
  const addOpt = (pid: string) => set({ options: [...draft.options.filter((x) => x !== pid), pid] });

  useEffect(() => setPlaceName(place?.name ?? ""), [place?.id, place?.name]);
  useEffect(() => {
    if (isNew && !draft.title) titleRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const set = (p: Partial<Item>) => ui.patchEditor(p);
  const setDates = (p: Partial<Item>) => {
    setDateErr("");
    set(p);
  };

  /** Switching the kind keeps what was already typed (name, place, notes, booking, cost…). */
  const switchKind = (k: ItemKind) => {
    if (k === draft.kind) return;
    const base = newItem(k, isDay(draft.day) ? draft.day : data.days[0].d, draft.id, draft.ts);
    setDateErr("");
    setTitleHint(false);
    setMultiOn(false);
    set({
      ...base,
      title: k === "flight" ? "" : draft.title,
      placeId: k === "flight" ? null : draft.placeId,
      options: k === "act" ? draft.options : [],
      cat: k === "hotel" ? "hotel" : k === "act" && draft.cat === "hotel" ? "otro" : draft.cat,
      time: isNew ? base.time : draft.time || base.time,
      end: isNew ? base.end : draft.end || base.end,
      notes: draft.notes,
      phone: draft.phone,
      ref: draft.ref,
      cost: draft.cost,
      spent: draft.spent,
      link: draft.link,
    });
  };

  const save = () => {
    const title = draft.title.trim() || placeName.trim() || place?.name || "";
    const tooLong = () => spanOf(itemDays([draft, ...data.trip.items.filter((x) => x.id !== draft.id)])) > MAX_TRIP_DAYS;
    const longMsg = `Con esas fechas el viaje duraría más de ${MAX_TRIP_DAYS} días. Revisa el año o el mes.`;
    let err = "";
    if (fl)
      err = !isDay(draft.day)
        ? "Elige la fecha del vuelo en el calendario."
        : !(draft.from in AIR) || !(draft.to in AIR)
          ? "Elige de dónde sale y a dónde llega el vuelo."
          : draft.from === draft.to
            ? "El origen y el destino tienen que ser distintos."
            : tooLong()
              ? longMsg
              : "";
    else if (ht)
      err = !isDay(draft.day)
        ? "Elige la fecha de llegada al hotel."
        : !isDay(draft.endDay)
          ? "Elige la fecha de salida del hotel."
          : draft.endDay <= draft.day
            ? "La salida tiene que ser al menos un día después de la llegada."
            : tooLong()
              ? longMsg
              : "";
    else if (multi)
      err = !isDay(draft.endDay)
        ? "Elige el día en que termina la actividad."
        : draft.endDay <= draft.day
          ? "Si dura varios días, tiene que terminar al menos un día después de empezar."
          : tooLong()
            ? longMsg
            : "";
    setDateErr(err);
    if (err) {
      if (!isDay(draft.day)) dateRef.current?.focus();
      else if (ht || multi) endDateRef.current?.focus();
      return;
    }
    if (ac && !title) {
      setTitleHint(true);
      titleRef.current?.focus();
      return;
    }
    // Changes to the place: custom name and/or position adjusted by hand.
    if (place && (moved || (placeName.trim() && placeName.trim() !== place.name))) {
      act.savePlace.mutate({
        ...place,
        name: placeName.trim() || place.name,
        ...(moved ? { lat: +moved.lat.toFixed(6), lng: +moved.lng.toFixed(6), approx: false } : {}),
      });
    }
    const link = draft.link.trim() ? safeUrl(draft.link.trim()) || safeUrl("https://" + draft.link.trim()) || "" : "";
    const it: Item = {
      ...draft,
      title: fl ? "Vuelo a " + (airport(draft.to)?.city ?? draft.to) : ht ? title || "Hotel" : title,
      cat: ht ? "hotel" : draft.cat,
      endDay: ht || multi ? draft.endDay : "",
      time: isTime(draft.time) ? draft.time : "",
      end: isTime(draft.end) ? draft.end : "",
      cost: draft.cost && draft.cost > 0 ? Math.round(draft.cost) : null,
      spent: draft.spent != null && draft.spent >= 0 ? Math.round(draft.spent) : null,
      link,
      ts: draft.ts || Date.now(),
    };
    act.saveItem.mutate(it, { onError: (e) => ui.setError(e.message) });
    ui.closeEditor();
    ui.reveal(it);
    ui.select(it.id, "list");
  };

  /** The activity's day among the trip days. If it spans several days, the end shifts with the start. */
  const daySelect = (
    <select
      id="ed-day"
      value={draft.day}
      onChange={(e) => {
        const v = e.target.value;
        setDates({ day: v, ...(multi && isDay(draft.day) && isDay(draft.endDay) ? { endDay: addDays(draft.endDay, dayDiff(draft.day, v)) } : {}) });
      }}
    >
      {data.days.map((d) => (
        <option key={d.d} value={d.d}>
          {d.dow} {d.n} de {d.month}
        </option>
      ))}
    </select>
  );

  const remove = () => {
    if (!armed) return setArmed(true);
    act.deleteItem.mutate(draft.id);
    ui.closeEditor();
  };

  return (
    <aside className="editor" aria-label={"Editar " + KIND_LABEL[draft.kind].toLowerCase()} style={{ ["--day" as string]: day.c }}>
      <header>
        <h2>{isNew ? NEW_TITLE[draft.kind] : fl ? `Vuelo ${draft.from} → ${draft.to}` : ht ? "Editar hotel" : "Editar actividad"}</h2>
        <button type="button" className="edit" aria-label="Cerrar" onClick={ui.closeEditor}>
          <Icon name="close" />
        </button>
      </header>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {isNew || !fl ? (
          <div className="f">
            <span className="l">Qué van a agregar</span>
            <div className="kinds" role="group" aria-label="Tipo">
              {ITEM_KINDS.filter((k) => isNew || k !== "flight").map((k) => (
                <button key={k} type="button" aria-pressed={draft.kind === k} onClick={() => switchKind(k)}>
                  <Icon name={KIND_ICON[k]} className="" />
                  {KIND_LABEL[k]}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {fl ? (
          <div className="grid2">
            {(["from", "to"] as const).map((k) => (
              <div className="f" key={k}>
                <label htmlFor={"ed-" + k}>{k === "from" ? "Sale de" : "Llega a"}</label>
                <select
                  id={"ed-" + k}
                  value={draft[k]}
                  onChange={(e) => setDates({ [k]: e.target.value })}
                >
                  {draft[k] in AIR ? null : <option value={draft[k]}>{draft[k] || "—"}</option>}
                  {(Object.keys(AIR) as AirportCode[]).map((code) => (
                    <option key={code} value={code}>
                      {AIR[code].city} ({code})
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>
        ) : (
          <div className="f">
            <label htmlFor="ed-title">{ht ? "Nombre del hotel" : "Qué van a hacer"}</label>
            <input
              ref={titleRef}
              type="text"
              id="ed-title"
              maxLength={120}
              placeholder={
                ht
                  ? "Grand Sirenis, Decameron, posada en San Luis…"
                  : titleHint
                    ? "Escribe qué van a hacer"
                    : "Almuerzo en San Luis, lancha a Johnny Cay…"
              }
              value={draft.title}
              onChange={(e) => set({ title: e.target.value })}
            />
          </div>
        )}
        {ht ? (
          <>
            <div className="grid2">
              <div className="f">
                <label htmlFor="ed-day">Llegada</label>
                <DateInput id="ed-day" inputRef={dateRef} value={draft.day} onChange={(v) => setDates({ day: v })} />
              </div>
              <div className="f">
                <label htmlFor="ed-time">Check-in</label>
                <input type="time" id="ed-time" value={draft.time} onChange={(e) => set({ time: e.target.value })} />
              </div>
            </div>
            <div className="grid2">
              <div className="f">
                <label htmlFor="ed-endday">Salida</label>
                <DateInput id="ed-endday" inputRef={endDateRef} value={draft.endDay} onChange={(v) => setDates({ endDay: v })} />
              </div>
              <div className="f">
                <label htmlFor="ed-end">Check-out</label>
                <input type="time" id="ed-end" value={draft.end} onChange={(e) => set({ end: e.target.value })} />
              </div>
            </div>
          </>
        ) : multi ? (
          <>
            <div className="grid2">
              <div className="f">
                <label htmlFor="ed-day">Empieza</label>
                {daySelect}
              </div>
              <div className="f">
                <label htmlFor="ed-time">Hora</label>
                <input type="time" id="ed-time" value={draft.time} onChange={(e) => set({ time: e.target.value })} />
              </div>
            </div>
            <div className="grid2">
              <div className="f">
                <label htmlFor="ed-endday">Termina</label>
                <DateInput
                  id="ed-endday"
                  inputRef={endDateRef}
                  min={isDay(draft.day) ? addDays(draft.day, 1) : undefined}
                  value={draft.endDay}
                  onChange={(v) => setDates({ endDay: v })}
                />
              </div>
              <div className="f">
                <label htmlFor="ed-end">Hora</label>
                <input type="time" id="ed-end" value={draft.end} onChange={(e) => set({ end: e.target.value })} />
              </div>
            </div>
          </>
        ) : (
          <div className="grid3">
            <div className="f">
              <label htmlFor="ed-day">{fl ? "Fecha" : "Día"}</label>
              {fl ? <DateInput id="ed-day" inputRef={dateRef} value={draft.day} onChange={(v) => setDates({ day: v })} /> : daySelect}
            </div>
            <div className="f">
              <label htmlFor="ed-time">{fl ? "Sale" : "Hora"}</label>
              <input type="time" id="ed-time" value={draft.time} onChange={(e) => set({ time: e.target.value })} />
            </div>
            <div className="f">
              <label htmlFor="ed-end">{fl ? "Llega" : "Hasta"}</label>
              <input type="time" id="ed-end" value={draft.end} onChange={(e) => set({ end: e.target.value })} />
            </div>
          </div>
        )}
        {ac ? (
          <label className="check">
            <input
              type="checkbox"
              checked={multi}
              onChange={(e) => {
                setMultiOn(e.target.checked);
                setDates({ endDay: e.target.checked ? addDays(isDay(draft.day) ? draft.day : data.days[0].d, 1) : "" });
              }}
            />
            Dura varios días
          </label>
        ) : null}
        {dateErr ? (
          <p className="hint err" role="alert">
            {dateErr}
          </p>
        ) : fl && arrivesNextDay(draft) ? (
          <p className="hint">Llega al día siguiente.</p>
        ) : ht && nights > 0 ? (
          <p className="hint">
            {nights} {nights === 1 ? "noche" : "noches"}
          </p>
        ) : actDays > 1 ? (
          <p className="hint">{actDays} días</p>
        ) : null}
        {fl ? (
          <div className="f">
            <label htmlFor="ed-airline">Aerolínea y número de vuelo</label>
            <input type="text" id="ed-airline" maxLength={60} value={draft.airline} onChange={(e) => set({ airline: e.target.value })} />
          </div>
        ) : (
          <>
            {ac ? (
              <div className="f">
                <span className="l">Categoría</span>
                <div className="cats">
                  {CAT_KEYS.map((k) => (
                    <label key={k}>
                      <input type="radio" name="ed-cat" value={k} checked={draft.cat === k} onChange={() => set({ cat: k })} />
                      {CATS[k]}
                    </label>
                  ))}
                </div>
              </div>
            ) : null}
            <div className="f">
              <span className="l">{ht ? "Hotel en el mapa" : "Lugar en el mapa"}</span>
              <div className="placebox">
                {place ? (
                  <div className="placecur">
                    <input type="text" maxLength={120} aria-label="Nombre del lugar" value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
                    <button type="button" className="btn small" onClick={() => set({ placeId: null })}>
                      Quitar
                    </button>
                    <div className="coords">
                      <span>
                        {(moved?.lat ?? place.lat).toFixed(5)}, {(moved?.lng ?? place.lng).toFixed(5)}
                      </span>
                      {place.approx && !moved ? <span className="tagx">aprox.</span> : null}
                      {place.googlePlaceId ? (
                        <a className="gm" href={mapsLink(place)} target="_blank" rel="noopener noreferrer">
                          Ver en Google Maps
                        </a>
                      ) : (
                        <span>Arrastra el pin blanco en el mapa para ajustarlo.</span>
                      )}
                    </div>
                  </div>
                ) : null}
                {data.trip.places.length ? (
                  <div className="orsaved">
                    <select
                      aria-label="Elegir de los sitios guardados"
                      value=""
                      onChange={(e) => {
                        const p = data.places.get(e.target.value);
                        if (!p) return;
                        set({ placeId: p.id, ...(draft.title ? {} : { title: p.name }), ...(isNew && draft.cat === "otro" ? { cat: p.cat } : {}) });
                      }}
                    >
                      <option value="">{place ? "Cambiar por un sitio guardado…" : "Elegir de mis sitios guardados…"}</option>
                      {data.trip.places.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}
                <PlaceSearch
                  mini
                  placeholder={place ? "O buscar otro lugar…" : ht ? "Buscar el hotel en Google…" : "Buscar el lugar en Google…"}
                  label={() => draft.title.trim()}
                  onPick={(c) => {
                    const id = act.saveCandidate(c);
                    set({ placeId: id, ...(draft.title ? {} : { title: c.name }), ...(isNew && draft.cat === "otro" ? { cat: c.cat } : {}) });
                    ui.focus({ kind: "point", lat: c.lat, lng: c.lng, zoom: 15 });
                  }}
                />
                {place ? null : (
                  <p className="hint">
                    Sin lugar, {ht ? "el hotel" : "la actividad"} aparece en la lista pero no en el mapa. Lo que busques queda en tus sitios guardados.
                  </p>
                )}
              </div>
            </div>
            {ac ? (
            <div className="f">
              <span className="l">Opciones para decidir</span>
              <div className="placebox">
                {opts.length ? (
                  <div className="optlist">
                    {opts.map((o) => (
                      <div key={o.p.id} className={"optitem" + (o.chosen ? " chosen" : "")}>
                        <span className="ltr">{o.chosen ? "✓" : o.letter}</span>
                        <b>{o.p.name}</b>
                        {o.chosen ? (
                          <button type="button" className="btn small" onClick={() => set({ placeId: null })}>
                            Sin decidir
                          </button>
                        ) : (
                          <button type="button" className="btn small" onClick={() => set({ placeId: o.p.id })}>
                            Elegir
                          </button>
                        )}
                        <button
                          type="button"
                          className="edit"
                          aria-label={"Quitar la opción " + o.p.name}
                          onClick={() => set({ options: draft.options.filter((x) => x !== o.p.id), ...(o.chosen ? { placeId: null } : {}) })}
                        >
                          <Icon name="close" />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="hint">Agrega varios sitios (por ejemplo, restaurantes para el almuerzo) y elijan después. El elegido queda como el lugar de la actividad.</p>
                )}
                {data.trip.places.some((p) => !draft.options.includes(p.id)) ? (
                  <div className="orsaved">
                    <select aria-label="Agregar una opción de los sitios guardados" value="" onChange={(e) => e.target.value && addOpt(e.target.value)}>
                      <option value="">Agregar opción de mis sitios guardados…</option>
                      {data.trip.places
                        .filter((p) => !draft.options.includes(p.id))
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                    </select>
                  </div>
                ) : null}
                <PlaceSearch mini placeholder="Buscar una opción en Google…" label={() => draft.title.trim()} onPick={(c) => addOpt(act.saveCandidate(c))} />
              </div>
            </div>
            ) : null}
          </>
        )}
        <div className="f">
          <label htmlFor="ed-notes">Comentarios</label>
          <textarea
            id="ed-notes"
            maxLength={4000}
            placeholder="Lo que no se les puede olvidar: qué llevar, con quién hablar, horarios…"
            value={draft.notes}
            onChange={(e) => set({ notes: e.target.value })}
          />
        </div>
        <div className="grid2">
          <div className="f">
            <label htmlFor="ed-phone">Teléfono o contacto</label>
            <input type="text" id="ed-phone" maxLength={80} value={draft.phone} onChange={(e) => set({ phone: e.target.value })} />
          </div>
          <div className="f">
            <label htmlFor="ed-ref">Reserva o código</label>
            <input type="text" id="ed-ref" maxLength={80} value={draft.ref} onChange={(e) => set({ ref: e.target.value })} />
          </div>
        </div>
        <div className="grid2">
          <div className="f">
            <label htmlFor="ed-cost">Presupuesto (COP, los dos)</label>
            <input
              type="number"
              id="ed-cost"
              min={0}
              step={1000}
              inputMode="numeric"
              value={draft.cost ?? ""}
              onChange={(e) => set({ cost: num(e.target.value) })}
            />
          </div>
          <div className="f">
            <label htmlFor="ed-spent">Gastado (COP)</label>
            <input
              type="number"
              id="ed-spent"
              min={0}
              step={1000}
              inputMode="numeric"
              placeholder="Sin confirmar"
              value={draft.spent ?? ""}
              onChange={(e) => set({ spent: num(e.target.value) })}
            />
          </div>
        </div>
        {draft.cost && draft.cost > 0 && draft.spent == null ? (
          <button type="button" className="btn small confirmbtn" onClick={() => set({ spent: Math.round(draft.cost!) })}>
            <Icon name="check" className="i" />
            Confirmar el presupuesto como gasto
          </button>
        ) : null}
        <div className="f">
          <label htmlFor="ed-link">Enlace</label>
          <input type="url" id="ed-link" maxLength={500} placeholder="https://" value={draft.link} onChange={(e) => set({ link: e.target.value })} />
        </div>
        <button type="submit" hidden />
      </form>
      <div className="actions">
        <button type="button" className="btn primary" onClick={save}>
          Guardar
        </button>
        <button type="button" className="btn" onClick={ui.closeEditor}>
          Cancelar
        </button>
        <span className="sp" />
        {isNew ? null : (
          <button type="button" className="btn danger" onClick={remove}>
            {armed ? "Sí, eliminar" : "Eliminar"}
          </button>
        )}
      </div>
    </aside>
  );
}
