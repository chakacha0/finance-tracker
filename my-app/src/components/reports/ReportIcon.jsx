const paths = {
  overview: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 17l3-3 2 2 3-4",
  operations: "M5 3l2 2 2.5-2L12 5l2.5-2L17 5l2-2v18l-2-2-2.5 2L12 19l-2.5 2L7 19l-2 2z M9 9h6 M9 13h6 M9 16h3",
  budget: "M20 8V6a2 2 0 0 0-2-2H6a3 3 0 0 0 0 6h14a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H6a3 3 0 0 1-3-3V7 M22 13h-5a2 2 0 0 0 0 4h5 M17 15h.01",
  deposits: "m3 9 9-5 9 5z M3 20h18 M5 17h14 M7 12v5 M12 12v5 M17 12v5",
  file: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 13h8 M8 17h6",
  spreadsheet: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 11h8v7H8z M8 14.5h8 M12 11v7",
  csv: "M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z M14 2v6h6 M8 12h.1 M11 12h5 M8 15h.1 M11 15h5 M8 18h.1 M11 18h5",
  folder: "M3 19V6a2 2 0 0 1 2-2h4l3 3h7a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z M3 11h18",
  search: "M16 11a5 5 0 1 1-10 0 5 5 0 0 1 10 0z m-1.5 3.5L20 20",
  view: "M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z",
  download: "M12 3v12 M8 11l4 4 4-4 M4 16v4h16v-4",
  more: "M5 12h.01 M12 12h.01 M19 12h.01",
  plus: "M12 5v14 M5 12h14",
};

export default function ReportIcon({ name }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={name === "more" ? 3 : 1.65}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={paths[name]} />
    </svg>
  );
}
