import { beforeEach, describe, expect, it } from "vitest";
import { blankItem } from "../../shared/trip";
import { useUI } from "./ui";

const ui = () => useUI.getState();

beforeEach(() => useUI.setState(useUI.getInitialState(), true));

describe("overlays", () => {
  it("keeps a single overlay open, and toggling the open one closes it", () => {
    ui().toggleOverlay("trip");
    expect(ui().overlay).toBe("trip");
    ui().toggleOverlay("account");
    expect(ui().overlay).toBe("account");
    ui().toggleOverlay("account");
    expect(ui().overlay).toBe("none");
  });

  it("keeps sheetId set only while the sheet is open", () => {
    ui().openSheet("a");
    expect(ui()).toMatchObject({ overlay: "sheet", sheetId: "a" });
    ui().toggleOverlay("saved");
    expect(ui()).toMatchObject({ overlay: "saved", sheetId: null });
    ui().openSheet("b");
    ui().closeOverlay();
    expect(ui()).toMatchObject({ overlay: "none", sheetId: null });
  });
});

describe("days", () => {
  it("selectDay shows the day on the map and closes the sheet", () => {
    ui().setMapScope("trip");
    ui().openSheet("a");
    ui().selectDay("2026-12-05");
    expect(ui()).toMatchObject({ day: "2026-12-05", mapScope: "day", overlay: "none", sheetId: null });
  });

  it("selectDay leaves other overlays open", () => {
    ui().toggleOverlay("saved");
    ui().selectDay("2026-12-05");
    expect(ui().overlay).toBe("saved");
  });

  it("reveal keeps the day when the item shows on it and switches otherwise", () => {
    ui().selectDay("2026-12-07");
    ui().setMapScope("trip");
    ui().reveal(blankItem({ kind: "hotel", day: "2026-12-04", endDay: "2026-12-07" }));
    expect(ui().day).toBe("2026-12-07");
    ui().reveal(blankItem({ day: "2026-12-05", endDay: "2026-12-08" }));
    expect(ui().day).toBe("2026-12-07");
    ui().reveal(blankItem({ day: "2026-12-05" }));
    expect(ui().day).toBe("2026-12-05");
    expect(ui().mapScope).toBe("trip");
  });
});

describe("openEditor", () => {
  it("closes any overlay, returns home and reveals the item", () => {
    ui().selectDay("2026-12-04");
    ui().setScreen("budget");
    ui().openSheet("x");
    const it = blankItem({ id: "x", day: "2026-12-06" });
    ui().openEditor(it, false);
    expect(ui()).toMatchObject({ overlay: "none", sheetId: null, screen: "home", day: "2026-12-06" });
    expect(ui().editor?.item.id).toBe("x");
  });
});
