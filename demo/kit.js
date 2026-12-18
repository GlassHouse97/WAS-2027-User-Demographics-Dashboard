// These controls are included only in the offline edition.
(() => {
  "use strict";
  const byId = (id) => document.getElementById(id);
  const picker = byId("localFile");
  const errorBox = byId("fileError");
  const original = byId("restoreDemo");
  let current = null,
    generation = 0;

  const kit = (window.demoKit = {
    summary: SAMPLE,
    get caption() {
      return current ? "Demo · " + current.name : "Demo with fictional registrations";
    },
    get label() {
      return current ? "Your workbook" : "Fictional sample";
    },
    showStatus() {
      const tag = document.createElement("b");
      tag.textContent = kit.label;
      const message = !current
        ? "Edit WAS-2027-demo.xlsx and save it. Drop it here or choose Open Excel file to see your changes."
        : current.handle
          ? "Save in Excel and switch back here to see changes."
          : "Drop the file again after saving to see your latest changes.";
      byId("status").replaceChildren(tag, message);
    },
    about: [
      [
        "Using your Excel file",
        "Edit the Registrations tab in WAS-2027-demo.xlsx and save it. Click Open Excel file or drag the saved workbook onto this page. Each time you reopen the dashboard, choose your file again to see your edits.",
      ],
      [
        "The demo",
        "The starting workbook contains 350 fictional registrations. Each row counts once. Your file stays in this tab and nothing is uploaded.",
      ],
      [
        "Your version",
        "Countries determine regions. Role groups come straight from the sheet. Each organization ID counts once. The median includes zero years and skips empty cells.",
      ],
      [
        "The charts",
        "The map and breakdowns respond to one another. The headline figures and timeline cover the entire workbook.",
      ],
      [
        "Credits",
        "Map data by Natural Earth. Flags by flag-icons. Local spreadsheet reading by SheetJS Community Edition. Fonts by Nunito and Open Sans.",
      ],
    ],
  });

  function showError(message) {
    byId("errorText").textContent = message + " The previous view is still here.";
    errorBox.hidden = false;
  }
  byId("dismissError").onclick = () => {
    errorBox.hidden = true;
  };
  function display(summary, file, keepFilters = false) {
    const previous = keepFilters ? { ...state } : null;
    current = file;
    kit.summary = summary;
    errorBox.hidden = true;
    original.hidden = !file;
    byId("getWorkbook").hidden = !!file;
    if (modal.open) modal.close();
    load();
    if (previous) {
      for (const id of ["region", "role", "band"]) {
        if ([...byId(id).options].some((option) => option.value === previous[id]))
          state[id] = previous[id];
      }
      if (summary.countries[previous.country]) state.country = previous.country;
      state.regional = previous.regional;
      state.daily = previous.daily;
      render();
      drawTimeline();
    }
  }
  original.onclick = () => {
    generation++;
    display(SAMPLE, null);
  };

  async function openFile(file, handle = null, refreshing = false) {
    const request = ++generation;
    let summary;
    try {
      if (handle) file = await handle.getFile();
      if (request !== generation) return;
      if (refreshing && file.lastModified === current.modified && file.size === current.size) return;
      if (!/\.(xlsx|csv)$/i.test(file.name)) {
        showError("Choose an .xlsx or .csv copy of the demo.");
        return;
      }
      if (file.size > 5 * 1024 * 1024) {
        showError("Choose a demo workbook under 5 MB.");
        return;
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (request !== generation) return;
      summary = readDemo(bytes, /\.csv$/i.test(file.name));
    } catch (error) {
      if (request === generation)
        showError(
          error instanceof DOMException ? "Open the saved file again to reconnect it." : error.message,
        );
      return;
    }
    display(
      summary,
      { handle, name: file.name, modified: file.lastModified, size: file.size },
      refreshing,
    );
  }

  picker.onchange = () => {
    const file = picker.files[0];
    picker.value = "";
    if (file) openFile(file);
  };
  byId("chooseFile").onclick = async () => {
    // A read-only handle lets us pick up subsequent Excel saves in supporting browsers.
    if (!window.showOpenFilePicker) return picker.click();
    try {
      const [handle] = await window.showOpenFilePicker({
        types: [
          {
            description: "Demo workbook",
            accept: {
              "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": [".xlsx"],
              "text/csv": [".csv"],
            },
          },
        ],
      });
      await openFile(null, handle);
    } catch (error) {
      if (error.name !== "AbortError") picker.click();
    }
  };
  const dropHint = byId("dropHint");
  window.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    dropHint.hidden = false;
  });
  window.addEventListener("dragleave", (event) => {
    if (!event.relatedTarget) dropHint.hidden = true;
  });
  window.addEventListener("drop", async (event) => {
    event.preventDefault();
    dropHint.hidden = true;
    const transfer = event.dataTransfer;
    if (transfer.files.length !== 1) return showError("Drop one workbook at a time.");
    const file = transfer.files[0];
    const handle = await transfer.items[0]?.getAsFileSystemHandle?.().catch(() => null);
    openFile(file, handle?.kind === "file" ? handle : null);
  });
  window.addEventListener("focus", () => {
    if (current?.handle) openFile(null, current.handle, true);
  });
})();
