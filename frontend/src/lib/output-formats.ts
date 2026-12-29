/** Files the extracted data can be downloaded as. The server decides what is
 * valid; keep this list in step with its `OutputFormat`. */
export const outputFormats = [
  { value: "xlsx", label: "Excel" },
  { value: "csv", label: "CSV" },
  { value: "pdf", label: "PDF" },
  { value: "docx", label: "Word" },
  { value: "json", label: "JSON" },
  { value: "xml", label: "XML" },
  { value: "html", label: "HTML" },
  { value: "md", label: "Markdown" },
  { value: "txt", label: "Plain text" },
] as const;

export function outputFormatLabel(value: string) {
  return outputFormats.find((format) => format.value === value)?.label ?? value.toUpperCase();
}
