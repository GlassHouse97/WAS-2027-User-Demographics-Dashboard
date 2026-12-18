# Offline Excel demo

[Download the demo kit](https://github.com/GlassHouse97/WAS-2027-User-Demographics-Dashboard/releases/latest/download/WAS-2027-volunteer-demo.zip) to use it directly. It works offline. Only the standalone edition includes the spreadsheet reader.

## Files

- [README - Start Here.txt](../demo/README%20-%20Start%20Here.txt) explains how to open the dashboard and see changes from the Excel workbook.
- [WAS-2027-demo.xlsx](../demo/WAS-2027-demo.xlsx) contains 350 fictional registrations. Each nonempty registration row counts once. The ID column is a label. The dashboard counts unique nonblank organization IDs.
- [reader.js](../demo/reader.js) reads the Registrations sheet or the [original CSV](../demo/fictional-registrations.csv). It recalculates geography from Country and experience bands from Years in Analytics. Custom role names appear directly in the charts.
- [kit.js](../demo/kit.js) handles opening a file, returning to the original view and refreshing the charts. When the browser provides a [readable file handle](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/getFile), switching back to the tab checks for a newer save. Other browsers can reload a file by dropping or selecting it again. Opening a new tab starts from the fictional sample.
- The demo reuses [the dashboard](../public/app.js) and the bundled map. The release ZIP contains no ticket snapshot or organizer files. Workbook rows stay in browser memory.

## Build and verification

From the project root, `python tools/build_demo.py` writes the standalone HTML and ZIP to `dist/`. The build uses the Python standard library and inlines local assets. The reviewed workbook hash protects the download from accidental substitution.

`node --test tests/demo-reader.test.js` compares the workbook and CSV with the bundled sample and checks calculations after edits. `python -m unittest discover -s tests` covers the Python importer and sample. The existing `python -m dashboard --sample` regenerates only the original fictional CSV and sample.js. If the fictional data changes, update the Excel template and verify all three representations before updating the hash.

The offline [SheetJS CE 0.20.3 mini build](https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.mini.min.js) is included with its [Apache 2.0 license and attribution](../demo/vendor/SheetJS-LICENSE.txt). Its SHA-256 is `0cb353f830d7288385492c83d277b058ddeac664ca51cf1393aa1fd3e2b70939`. The bundle includes notices for the fonts and flags as well.
