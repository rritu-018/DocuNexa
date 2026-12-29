//! Turns extracted results into the file the person asked for. CPU-bound: call
//! from `spawn_blocking`.

use std::collections::HashSet;
use std::io::{Cursor, Write as _};
use std::sync::LazyLock;

use anyhow::{Context, Result};
use docunexa_core::output::{self, DocumentResult, OutputFormat, Table, as_number, escape_xml};
use krilla::color::rgb;
use krilla::geom::{PathBuilder, Point, Rect};
use krilla::page::PageSettings;
use krilla::paint::Fill;
use krilla::surface::Surface;
use krilla::text::{Font, TextDirection};
use rust_xlsxwriter::{Format, FormatAlign, Workbook, Worksheet};
use skrifa::MetadataProvider;
use skrifa::instance::{LocationRef, Size};

pub fn render(format: OutputFormat, results: &[DocumentResult]) -> Result<Vec<u8>> {
    Ok(match format {
        OutputFormat::Csv => output::render_csv(results).into_bytes(),
        OutputFormat::Json => output::render_json(results).into_bytes(),
        OutputFormat::Xml => output::render_xml(results).into_bytes(),
        OutputFormat::Html => output::render_html(results).into_bytes(),
        OutputFormat::Markdown => output::render_markdown(results).into_bytes(),
        OutputFormat::Text => output::render_text(results).into_bytes(),
        OutputFormat::Xlsx => render_xlsx(results)?,
        OutputFormat::Docx => render_docx(results)?,
        OutputFormat::Pdf => render_pdf(results)?,
    })
}

// ---------------------------------------------------------------------------
// Excel
// ---------------------------------------------------------------------------

const MAX_CELL_CHARS: usize = 32_767;
const MAX_SHEET_ROWS: usize = 1_048_576;
const MAX_SHEET_COLUMNS: usize = 16_384;

/// Sheet names are limited to 31 characters, must be unique and cannot contain
/// some punctuation.
fn sheet_name(label: &str, taken: &mut HashSet<String>) -> String {
    let clean: String = label
        .chars()
        .map(|c| {
            if c.is_control() || "[]:*?/\\".contains(c) {
                ' '
            } else {
                c
            }
        })
        .collect();
    let clean = clean.trim().trim_matches('\'').trim();
    // Excel keeps "History" for itself.
    let clean = if clean.is_empty() || clean.eq_ignore_ascii_case("history") {
        "Table"
    } else {
        clean
    };
    // Excel counts UTF-16 units.
    let cut = |limit: usize| {
        let mut used = 0;
        clean
            .chars()
            .take_while(|c| {
                used += c.len_utf16();
                used <= limit
            })
            .collect::<String>()
            .trim_end()
            .to_string()
    };
    let mut name = cut(31);
    let mut n = 2;
    while !taken.insert(name.to_lowercase()) {
        name = format!("{} {n}", cut(26));
        n += 1;
    }
    name
}

struct Sheet<'a> {
    sheet: &'a mut Worksheet,
    widths: Vec<usize>,
}

impl<'a> Sheet<'a> {
    fn new(book: &'a mut Workbook, name: &str) -> Result<Self> {
        let sheet = book.add_worksheet();
        sheet.set_name(name)?;
        Ok(Self {
            sheet,
            widths: Vec::new(),
        })
    }

    /// Values are written as text or numbers, never as formulas.
    fn write(&mut self, row: usize, col: usize, value: &str, format: &Format) -> Result<()> {
        if self.widths.len() <= col {
            self.widths.resize(col + 1, 8);
        }
        let longest = value.lines().map(|l| l.chars().count()).max().unwrap_or(0);
        self.widths[col] = self.widths[col].max(longest + 2).min(60);
        let (row, col) = (row as u32, col as u16);
        match as_number(value) {
            Some(number) => {
                let places = value.rsplit_once('.').map_or(0, |(_, d)| d.len());
                let mut pattern = if value.contains(',') { "#,##0" } else { "0" }.to_string();
                if places > 0 {
                    pattern.push('.');
                    pattern.push_str(&"0".repeat(places));
                }
                let format = format.clone().set_num_format(pattern);
                self.sheet
                    .write_number_with_format(row, col, number, &format)?;
            }
            None if value.chars().count() > MAX_CELL_CHARS / 2 => {
                let note = "… (cut: longer than an Excel cell can hold)";
                let mut room = MAX_CELL_CHARS - note.chars().count();
                let mut text: String = value
                    .chars()
                    .take_while(|c| {
                        let fits = room >= c.len_utf16();
                        room = room.saturating_sub(c.len_utf16());
                        fits
                    })
                    .collect();
                if text.len() < value.len() {
                    text.push_str(note);
                }
                self.sheet
                    .write_string_with_format(row, col, text, format)?;
            }
            None => {
                self.sheet
                    .write_string_with_format(row, col, value, format)?;
            }
        }
        Ok(())
    }

    fn finish(self) -> Result<()> {
        for (col, width) in self.widths.iter().enumerate() {
            self.sheet.set_column_width(col as u16, *width as f64)?;
        }
        Ok(())
    }
}

fn render_xlsx(results: &[DocumentResult]) -> Result<Vec<u8>> {
    let head = Format::new().set_bold().set_align(FormatAlign::Top);
    let body = Format::new().set_text_wrap().set_align(FormatAlign::Top);
    let mut book = Workbook::new();
    let mut taken = HashSet::new();

    // Tables with the same name in several documents share one sheet, so a
    // batch of statements becomes one list. Columns are matched by name.
    struct Group<'a> {
        label: &'a str,
        columns: Vec<&'a str>,
        parts: Vec<(&'a str, &'a Table)>,
    }
    let mut groups: Vec<Group> = Vec::new();
    for result in results {
        let mut used = HashSet::new();
        for (label, table) in result.tables() {
            let key = label.to_lowercase();
            // Two tables of one document with the same name stay apart.
            let shared = used.insert(key.clone());
            let at = groups
                .iter()
                .position(|g| shared && g.label.to_lowercase() == key)
                .unwrap_or_else(|| {
                    groups.push(Group {
                        label,
                        columns: Vec::new(),
                        parts: Vec::new(),
                    });
                    groups.len() - 1
                });
            for column in &table.columns {
                if !groups[at].columns.contains(&column.as_str()) {
                    groups[at].columns.push(column);
                }
            }
            groups[at].parts.push((&result.filename, table));
        }
    }

    let many = results.len() > 1;
    if many {
        let mut labels: Vec<(String, &str)> = Vec::new();
        for (label, _) in results.iter().flat_map(DocumentResult::texts) {
            let key = label.to_lowercase();
            if !labels.iter().any(|(k, _)| *k == key) && labels.len() < MAX_SHEET_COLUMNS - 2 {
                labels.push((key, label));
            }
        }
        let mut sheet = Sheet::new(&mut book, &sheet_name("Documents", &mut taken))?;
        sheet.write(0, 0, "File", &head)?;
        sheet.write(0, 1, "Review status", &head)?;
        for (i, (_, label)) in labels.iter().enumerate() {
            sheet.write(0, i + 2, label, &head)?;
        }
        for (r, result) in results.iter().enumerate() {
            sheet.write(r + 1, 0, &result.filename, &body)?;
            sheet.write(r + 1, 1, &result.review_status, &body)?;
            for (i, (key, _)) in labels.iter().enumerate() {
                if let Some((_, value)) = result.texts().find(|(l, _)| l.to_lowercase() == *key) {
                    sheet.write(r + 1, i + 2, value, &body)?;
                }
            }
        }
        sheet.sheet.set_freeze_panes(1, 0)?;
        sheet.finish()?;
    } else if let Some(result) = results.first()
        && (result.texts().next().is_some() || groups.is_empty())
    {
        let mut sheet = Sheet::new(&mut book, &sheet_name("Fields", &mut taken))?;
        sheet.write(0, 0, "Field", &head)?;
        sheet.write(0, 1, "Value", &head)?;
        for (r, (label, value)) in result.texts().enumerate() {
            sheet.write(r + 1, 0, label, &head)?;
            sheet.write(r + 1, 1, value, &body)?;
        }
        sheet.sheet.set_freeze_panes(1, 0)?;
        sheet.finish()?;
    }

    for group in &groups {
        let shift = usize::from(many);
        let columns = &group.columns[..group.columns.len().min(MAX_SHEET_COLUMNS - shift)];
        let mut sheet = Sheet::new(&mut book, &sheet_name(group.label, &mut taken))?;
        if many {
            sheet.write(0, 0, "File", &head)?;
        }
        for (i, column) in columns.iter().enumerate() {
            sheet.write(0, i + shift, column, &head)?;
        }
        let rows = group
            .parts
            .iter()
            .flat_map(|(file, table)| table.rows.iter().map(move |row| (*file, *table, row)));
        for (r, (file, table, row)) in rows.enumerate() {
            anyhow::ensure!(
                r + 1 < MAX_SHEET_ROWS,
                "the table has more rows than Excel can hold"
            );
            if many {
                sheet.write(r + 1, 0, file, &body)?;
            }
            for (column, value) in table.columns.iter().zip(row) {
                if let Some(i) = columns.iter().position(|c| c == column)
                    && !value.is_empty()
                {
                    sheet.write(r + 1, i + shift, value, &body)?;
                }
            }
        }
        sheet.sheet.set_freeze_panes(1, 0)?;
        sheet.finish()?;
    }
    book.save_to_buffer()
        .context("could not write the Excel file")
}

// ---------------------------------------------------------------------------
// Word
// ---------------------------------------------------------------------------

/// More columns than this need a page turned sideways.
const PORTRAIT_COLUMNS: usize = 6;

fn is_wide(results: &[DocumentResult]) -> bool {
    results
        .iter()
        .flat_map(DocumentResult::tables)
        .any(|(_, t)| t.columns.len() > PORTRAIT_COLUMNS)
}

fn docx_paragraph(text: &str, style: &str, bold: bool) -> String {
    let style = if style.is_empty() {
        String::new()
    } else {
        format!("<w:pPr><w:pStyle w:val=\"{style}\"/></w:pPr>")
    };
    let bold = if bold { "<w:rPr><w:b/></w:rPr>" } else { "" };
    let lines: Vec<String> = text
        .lines()
        .map(|l| format!("<w:t xml:space=\"preserve\">{}</w:t>", escape_xml(l)))
        .collect();
    format!(
        "<w:p>{style}<w:r>{bold}{}</w:r></w:p>",
        lines.join("<w:br/>")
    )
}

fn docx_table(header: Option<&[String]>, rows: &[Vec<String>], bold_first: bool) -> String {
    let columns = header
        .map(<[String]>::len)
        .or_else(|| rows.first().map(Vec::len))
        .unwrap_or(0);
    let mut out = String::from(
        "<w:tbl><w:tblPr><w:tblStyle w:val=\"Grid\"/><w:tblW w:w=\"5000\" w:type=\"pct\"/></w:tblPr><w:tblGrid>",
    );
    out.push_str(&"<w:gridCol/>".repeat(columns));
    out.push_str("</w:tblGrid>");
    let cell = |text: &str, bold: bool| {
        format!(
            "<w:tc><w:tcPr><w:tcW w:w=\"0\" w:type=\"auto\"/></w:tcPr>{}</w:tc>",
            docx_paragraph(text, "", bold)
        )
    };
    if let Some(header) = header {
        out.push_str("<w:tr><w:trPr><w:tblHeader/></w:trPr>");
        header.iter().for_each(|h| out.push_str(&cell(h, true)));
        out.push_str("</w:tr>");
    }
    for row in rows {
        out.push_str("<w:tr><w:trPr><w:cantSplit/></w:trPr>");
        for (i, value) in row.iter().enumerate() {
            out.push_str(&cell(value, bold_first && i == 0));
        }
        out.push_str("</w:tr>");
    }
    // Word joins tables that touch.
    out.push_str("</w:tbl><w:p/>");
    out
}

fn render_docx(results: &[DocumentResult]) -> Result<Vec<u8>> {
    let mut body = String::new();
    for result in results {
        body.push_str(&docx_paragraph(&result.filename, "Heading1", false));
        body.push_str(&docx_paragraph(
            &format!("Review status: {}", result.review_status),
            "",
            false,
        ));
        let fields: Vec<Vec<String>> = result
            .texts()
            .map(|(l, v)| vec![l.to_string(), v.to_string()])
            .collect();
        if !fields.is_empty() {
            body.push_str(&docx_table(None, &fields, true));
        }
        for (label, table) in result.tables() {
            body.push_str(&docx_paragraph(label, "Heading2", false));
            body.push_str(&docx_table(Some(&table.columns), &table.rows, false));
        }
    }
    let page = if is_wide(results) {
        "<w:pgSz w:w=\"16838\" w:h=\"11906\" w:orient=\"landscape\"/>"
    } else {
        "<w:pgSz w:w=\"11906\" w:h=\"16838\"/>"
    };
    const W: &str = "xmlns:w=\"http://schemas.openxmlformats.org/wordprocessingml/2006/main\"";
    const XML: &str = "<?xml version=\"1.0\" encoding=\"UTF-8\" standalone=\"yes\"?>\n";
    let document = format!(
        "{XML}<w:document {W}><w:body>{body}<w:sectPr>{page}<w:pgMar w:top=\"1000\" w:right=\"1000\" w:bottom=\"1000\" w:left=\"1000\" w:header=\"500\" w:footer=\"500\" w:gutter=\"0\"/></w:sectPr></w:body></w:document>"
    );
    let heading = |id: &str, name: &str, size: u32| {
        format!(
            "<w:style w:type=\"paragraph\" w:styleId=\"{id}\"><w:name w:val=\"{name}\"/><w:basedOn w:val=\"Normal\"/><w:next w:val=\"Normal\"/><w:pPr><w:keepNext/><w:spacing w:before=\"240\" w:after=\"80\"/></w:pPr><w:rPr><w:b/><w:sz w:val=\"{size}\"/></w:rPr></w:style>"
        )
    };
    let borders: String = ["top", "left", "bottom", "right", "insideH", "insideV"]
        .iter()
        .map(|side| {
            format!("<w:{side} w:val=\"single\" w:sz=\"4\" w:space=\"0\" w:color=\"B9B6C3\"/>")
        })
        .collect();
    let styles = format!(
        "{XML}<w:styles {W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii=\"Calibri\" w:hAnsi=\"Calibri\" w:cs=\"Calibri\"/><w:sz w:val=\"20\"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after=\"40\"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type=\"paragraph\" w:default=\"1\" w:styleId=\"Normal\"><w:name w:val=\"Normal\"/></w:style>{}{}<w:style w:type=\"table\" w:styleId=\"Grid\"><w:name w:val=\"Table Grid\"/><w:tblPr><w:tblBorders>{borders}</w:tblBorders><w:tblCellMar><w:left w:w=\"90\" w:type=\"dxa\"/><w:right w:w=\"90\" w:type=\"dxa\"/></w:tblCellMar></w:tblPr></w:style></w:styles>",
        heading("Heading1", "heading 1", 32),
        heading("Heading2", "heading 2", 24),
    );
    const REL: &str = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    const PKG: &str = "http://schemas.openxmlformats.org/package/2006";
    let part = "application/vnd.openxmlformats-officedocument.wordprocessingml";
    let mut zip = zip::ZipWriter::new(Cursor::new(Vec::new()));
    for (name, content) in [
        (
            "[Content_Types].xml",
            format!(
                "{XML}<Types xmlns=\"{PKG}/content-types\"><Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/><Default Extension=\"xml\" ContentType=\"application/xml\"/><Override PartName=\"/word/document.xml\" ContentType=\"{part}.document.main+xml\"/><Override PartName=\"/word/styles.xml\" ContentType=\"{part}.styles+xml\"/></Types>"
            ),
        ),
        (
            "_rels/.rels",
            format!(
                "{XML}<Relationships xmlns=\"{PKG}/relationships\"><Relationship Id=\"rId1\" Type=\"{REL}/officeDocument\" Target=\"word/document.xml\"/></Relationships>"
            ),
        ),
        (
            "word/_rels/document.xml.rels",
            format!(
                "{XML}<Relationships xmlns=\"{PKG}/relationships\"><Relationship Id=\"rId1\" Type=\"{REL}/styles\" Target=\"styles.xml\"/></Relationships>"
            ),
        ),
        ("word/styles.xml", styles),
        ("word/document.xml", document),
    ] {
        zip.start_file(name, zip::write::SimpleFileOptions::default())?;
        zip.write_all(content.as_bytes())?;
    }
    Ok(zip.finish()?.into_inner())
}

// ---------------------------------------------------------------------------
// PDF
// ---------------------------------------------------------------------------

struct Face {
    font: Font,
    data: &'static [u8],
}

struct Faces {
    regular: [Face; 2],
    bold: [Face; 2],
}

static FACES: LazyLock<Faces> = LazyLock::new(|| {
    let face = |data: &'static [u8]| Face {
        font: Font::new(data.into(), 0).expect("bundled font"),
        data,
    };
    const LATIN: &[u8] = include_bytes!("../assets/fonts/NotoSans-Regular.ttf");
    const BOLD: &[u8] = include_bytes!("../assets/fonts/NotoSans-Bold.ttf");
    const DEVANAGARI: &[u8] = include_bytes!("../assets/fonts/NotoSansDevanagari-Regular.ttf");
    Faces {
        regular: [face(LATIN), face(DEVANAGARI)],
        bold: [face(BOLD), face(DEVANAGARI)],
    }
});

/// Character widths of the bundled fonts, plus which font has a character.
struct Ruler {
    maps: Vec<(
        skrifa::charmap::Charmap<'static>,
        skrifa::metrics::GlyphMetrics<'static>,
    )>,
    bold: bool,
}

/// Characters that take no room and never decide which font is used.
fn is_joiner(c: char) -> bool {
    matches!(c, '\u{200b}'..='\u{200f}' | '\u{feff}' | '\u{2060}')
}

impl Ruler {
    fn new(bold: bool) -> Self {
        let faces: &'static Faces = &FACES;
        let faces = if bold { &faces.bold } else { &faces.regular };
        let maps = faces
            .iter()
            .map(|face| {
                let font = skrifa::FontRef::new(face.data).expect("bundled font");
                (
                    font.charmap(),
                    font.glyph_metrics(Size::new(1.0), LocationRef::default()),
                )
            })
            .collect();
        Self { maps, bold }
    }

    fn faces(&self) -> &'static [Face; 2] {
        if self.bold {
            &FACES.bold
        } else {
            &FACES.regular
        }
    }

    fn covers(&self, face: usize, c: char) -> bool {
        self.maps[face].0.map(c).is_some()
    }

    fn face_for(&self, c: char, current: usize) -> Option<usize> {
        if is_joiner(c) || self.covers(current, c) {
            return Some(current);
        }
        (0..self.maps.len()).find(|&i| self.covers(i, c))
    }

    fn char_width(&self, face: usize, c: char) -> f32 {
        if is_joiner(c) {
            return 0.0;
        }
        let (map, metrics) = &self.maps[face];
        map.map(c)
            .and_then(|glyph| metrics.advance_width(glyph))
            .unwrap_or(0.0)
    }

    /// Stretches of text drawn with one font: `(font, width, text)` at size 1.
    fn runs(&self, text: &str) -> Vec<(usize, f32, String)> {
        let mut runs: Vec<(usize, f32, String)> = Vec::new();
        for c in text.chars() {
            let current = runs.last().map_or(0, |r| r.0);
            let face = self.face_for(c, current).unwrap_or(0);
            let width = self.char_width(face, c);
            match runs.last_mut() {
                Some(run) if run.0 == face => {
                    run.1 += width;
                    run.2.push(c);
                }
                _ => runs.push((face, width, c.to_string())),
            }
        }
        runs
    }

    fn width(&self, text: &str) -> f32 {
        self.runs(text).iter().map(|r| r.1).sum()
    }

    /// Breaks text into lines no wider than `limit` (at size 1).
    fn wrap(&self, text: &str, limit: f32) -> Vec<String> {
        let mut lines = Vec::new();
        for paragraph in text.lines() {
            let mut line = String::new();
            let mut used = 0.0;
            for word in paragraph.split_inclusive(' ') {
                let width = self.width(word.trim_end());
                if used + width > limit && !line.is_empty() {
                    lines.push(std::mem::take(&mut line));
                    used = 0.0;
                }
                if width > limit {
                    // An unbroken string such as a reference number.
                    for c in word.chars() {
                        let w = self.width(c.encode_utf8(&mut [0; 4]));
                        if used + w > limit && !line.is_empty() {
                            lines.push(std::mem::take(&mut line));
                            used = 0.0;
                        }
                        line.push(c);
                        used += w;
                    }
                } else {
                    line.push_str(word);
                    used += self.width(word);
                }
            }
            lines.push(line);
        }
        if lines.is_empty() {
            lines.push(String::new());
        }
        lines
    }
}

const MARGIN: f32 = 40.0;
const PAD: f32 = 4.0;
const LEADING: f32 = 1.35;
const INK: (u8, u8, u8) = (28, 27, 34);
const RULE: (u8, u8, u8) = (201, 198, 210);
const HEAD: (u8, u8, u8) = (241, 239, 246);

struct Mark {
    x: f32,
    y: f32,
    kind: MarkKind,
}

enum MarkKind {
    Text {
        text: String,
        size: f32,
        bold: bool,
    },
    Box {
        width: f32,
        height: f32,
        color: (u8, u8, u8),
    },
}

/// Lays content out as marks per page, then draws every page once.
struct Layout {
    width: f32,
    height: f32,
    y: f32,
    pages: Vec<Vec<Mark>>,
    regular: Ruler,
    bold: Ruler,
    missing: bool,
}

struct Row<'a> {
    cells: &'a [String],
    bold: bool,
    bold_first: bool,
}

impl Layout {
    fn new(wide: bool) -> Self {
        let (width, height) = if wide {
            (841.89, 595.28)
        } else {
            (595.28, 841.89)
        };
        Self {
            width,
            height,
            y: MARGIN,
            pages: vec![Vec::new()],
            regular: Ruler::new(false),
            bold: Ruler::new(true),
            missing: false,
        }
    }

    fn ruler(&self, bold: bool) -> &Ruler {
        if bold { &self.bold } else { &self.regular }
    }

    fn add(&mut self, x: f32, y: f32, kind: MarkKind) {
        self.pages
            .last_mut()
            .expect("at least one page")
            .push(Mark { x, y, kind });
    }

    fn new_page(&mut self) {
        self.pages.push(Vec::new());
        self.y = MARGIN;
    }

    fn room(&self) -> f32 {
        self.height - MARGIN - self.y
    }

    /// Replaces what the bundled fonts cannot draw, and remembers doing so.
    fn printable(&mut self, text: &str) -> String {
        text.chars()
            .filter_map(|c| match c {
                '\n' => Some(c),
                '\t' => Some(' '),
                c if c.is_control() => None,
                c if self.regular.face_for(c, 0).is_some() => Some(c),
                _ => {
                    self.missing = true;
                    Some('?')
                }
            })
            .collect()
    }

    fn paragraph(&mut self, text: &str, size: f32, bold: bool, after: f32) {
        let text = self.printable(text);
        let limit = (self.width - 2.0 * MARGIN) / size;
        for line in self.ruler(bold).wrap(&text, limit) {
            if self.room() < size * LEADING {
                self.new_page();
            }
            self.add(
                MARGIN,
                self.y + size,
                MarkKind::Text {
                    text: line,
                    size,
                    bold,
                },
            );
            self.y += size * LEADING;
        }
        self.y += after;
    }

    fn column_widths(
        &self,
        header: Option<&[String]>,
        rows: &[Vec<String>],
        size: f32,
    ) -> Vec<f32> {
        let columns = header
            .map(<[String]>::len)
            .or_else(|| rows.first().map(Vec::len))
            .unwrap_or(0);
        let total = self.width - 2.0 * MARGIN;
        // Sampling keeps very long tables fast; widths only need to be close.
        let step = (rows.len() / 500).max(1);
        let mut wanted: Vec<f32> = (0..columns)
            .map(|i| {
                let head = header.map_or(0.0, |h| self.bold.width(&h[i]));
                rows.iter()
                    .step_by(step)
                    .filter_map(|r| r.get(i))
                    .flat_map(|v| v.lines().take(5))
                    .map(|l| self.regular.width(l))
                    .fold(head, f32::max)
                    * size
                    + 2.0 * PAD
                    + 2.0
            })
            .collect();
        let sum: f32 = wanted.iter().sum();
        if sum <= total {
            let spare = (total - sum) / columns.max(1) as f32;
            wanted.iter_mut().for_each(|w| *w += spare);
            return wanted;
        }
        // Narrow columns keep the width they need; wide ones share the rest.
        let mut fixed = vec![false; columns];
        loop {
            let open = fixed.iter().filter(|f| !**f).count().max(1) as f32;
            let left: f32 = total
                - wanted
                    .iter()
                    .zip(&fixed)
                    .filter(|(_, f)| **f)
                    .map(|(w, _)| w)
                    .sum::<f32>();
            let share = left / open;
            let mut changed = false;
            for i in 0..columns {
                if !fixed[i] && wanted[i] <= share {
                    fixed[i] = true;
                    changed = true;
                }
            }
            if !changed {
                for i in 0..columns {
                    if !fixed[i] {
                        wanted[i] = share;
                    }
                }
                return wanted;
            }
        }
    }

    fn row(&mut self, row: &Row, header: Option<&Row>, widths: &[f32], size: f32) {
        let line_height = size * LEADING;
        let mut cells: Vec<(bool, Vec<String>)> = Vec::new();
        for (i, (value, width)) in row.cells.iter().zip(widths).enumerate() {
            let bold = row.bold || (row.bold_first && i == 0);
            let text = self.printable(value);
            let limit = ((width - 2.0 * PAD) / size).max(1.0);
            cells.push((bold, self.ruler(bold).wrap(&text, limit)));
        }
        let lines = cells.iter().map(|c| c.1.len()).max().unwrap_or(1);
        let mut from = 0;
        while from < lines {
            let fits = ((self.room() - 2.0 * PAD) / line_height).floor().max(0.0) as usize;
            let full_page = ((self.height - 2.0 * MARGIN - 2.0 * PAD) / line_height) as usize;
            // Rows stay in one piece unless they are taller than half a page.
            let left = lines - from;
            if fits == 0 || (left > fits && left <= full_page / 2) {
                self.new_page();
                if let Some(header) = header {
                    self.row(header, None, widths, size);
                }
                continue;
            }
            let count = left.min(fits);
            let height = count as f32 * line_height + 2.0 * PAD;
            let total: f32 = widths.iter().sum();
            if row.bold {
                self.add(
                    MARGIN,
                    self.y,
                    MarkKind::Box {
                        width: total,
                        height,
                        color: HEAD,
                    },
                );
            }
            let rule = |width, height| MarkKind::Box {
                width,
                height,
                color: RULE,
            };
            self.add(MARGIN, self.y, rule(total, 0.6));
            self.add(MARGIN, self.y + height, rule(total, 0.6));
            let mut x = MARGIN;
            self.add(x, self.y, rule(0.6, height + 0.6));
            for ((bold, text), width) in cells.iter().zip(widths) {
                for (n, line) in text.iter().skip(from).take(count).enumerate() {
                    self.add(
                        x + PAD,
                        self.y + PAD + size + n as f32 * line_height,
                        MarkKind::Text {
                            text: line.clone(),
                            size,
                            bold: *bold,
                        },
                    );
                }
                x += width;
                self.add(x, self.y, rule(0.6, height + 0.6));
            }
            self.y += height;
            from += count;
        }
    }

    fn table(&mut self, header: Option<&[String]>, rows: &[Vec<String>], bold_first: bool) {
        let columns = header.map_or(2, <[String]>::len);
        let size = match columns {
            0..=6 => 9.0,
            7..=10 => 8.0,
            _ => 6.5,
        };
        let widths = self.column_widths(header, rows, size);
        let header = header.map(|cells| Row {
            cells,
            bold: true,
            bold_first: false,
        });
        if let Some(header) = &header {
            // Never leave a header alone at the foot of a page.
            if self.room() < 4.0 * size * LEADING {
                self.new_page();
            }
            self.row(header, None, &widths, size);
        }
        for cells in rows {
            let row = Row {
                cells,
                bold: false,
                bold_first,
            };
            self.row(&row, header.as_ref(), &widths, size);
        }
        self.y += 14.0;
    }

    fn draw(self) -> Result<Vec<u8>> {
        let mut document = krilla::Document::new();
        for marks in &self.pages {
            let settings =
                PageSettings::from_wh(self.width, self.height).context("invalid page size")?;
            let mut page = document.start_page_with(settings);
            let mut surface = page.surface();
            for mark in marks {
                match &mark.kind {
                    MarkKind::Box {
                        width,
                        height,
                        color,
                    } => {
                        fill(&mut surface, *color);
                        if let Some(rect) = Rect::from_xywh(mark.x, mark.y, *width, *height) {
                            let mut path = PathBuilder::new();
                            path.push_rect(rect);
                            if let Some(path) = path.finish() {
                                surface.draw_path(&path);
                            }
                        }
                    }
                    MarkKind::Text { text, size, bold } => {
                        fill(&mut surface, INK);
                        let ruler = self.ruler(*bold);
                        let mut x = mark.x;
                        for (face, width, run) in ruler.runs(text) {
                            surface.draw_text(
                                Point::from_xy(x, mark.y),
                                ruler.faces()[face].font.clone(),
                                *size,
                                &run,
                                false,
                                TextDirection::Auto,
                            );
                            x += width * size;
                        }
                    }
                }
            }
            surface.finish();
            page.finish();
        }
        document
            .finish()
            .map_err(|e| anyhow::anyhow!("could not write the PDF: {e:?}"))
    }
}

fn fill(surface: &mut Surface, (r, g, b): (u8, u8, u8)) {
    surface.set_fill(Some(Fill {
        paint: rgb::Color::new(r, g, b).into(),
        ..Fill::default()
    }));
}

fn render_pdf(results: &[DocumentResult]) -> Result<Vec<u8>> {
    let mut layout = Layout::new(is_wide(results));
    for (i, result) in results.iter().enumerate() {
        if i > 0 {
            layout.new_page();
        }
        layout.paragraph(&result.filename, 16.0, true, 2.0);
        layout.paragraph(
            &format!("Review status: {}", result.review_status),
            9.0,
            false,
            10.0,
        );
        let fields: Vec<Vec<String>> = result
            .texts()
            .map(|(l, v)| vec![l.to_string(), v.to_string()])
            .collect();
        if !fields.is_empty() {
            layout.table(None, &fields, true);
        }
        for (label, table) in result.tables() {
            if layout.room() < 90.0 {
                layout.new_page();
            }
            layout.paragraph(label, 12.0, true, 4.0);
            layout.table(Some(&table.columns), &table.rows, false);
        }
    }
    if layout.missing {
        layout.paragraph(
            "Some characters could not be shown in this PDF and appear as a question mark. Every other format has them in full.",
            9.0,
            false,
            0.0,
        );
    }
    layout.draw()
}

#[cfg(test)]
mod tests {
    use super::*;
    use docunexa_core::output::{Entry, output_value};

    fn result(name: &str, rows: usize) -> DocumentResult {
        let table: Vec<_> = (1..=rows)
            .map(|n| {
                serde_json::json!({
                    "No.": n.to_string(), "Due date": "2026-01-05", "Principal": "12,345.50",
                    "Note": "=HYPERLINK(\"http://x\")"
                })
            })
            .collect();
        let entry = |label: &str, value: &str| Entry {
            label: label.into(),
            value: output_value(value),
        };
        DocumentResult {
            filename: name.into(),
            review_status: "Approved".into(),
            entries: vec![
                entry("Borrower", "आशा राव & <Sons> ₹"),
                entry("Loan account", "000123456789"),
                entry("EMI/schedule: all", &serde_json::to_string(&table).unwrap()),
            ],
        }
    }

    fn pages(bytes: &[u8]) -> String {
        let mut file = tempfile::NamedTempFile::new().unwrap();
        file.write_all(bytes).unwrap();
        let out = std::process::Command::new("pdftotext")
            .args(["-layout", file.path().to_str().unwrap(), "-"])
            .output()
            .unwrap();
        assert!(out.status.success(), "{out:?}");
        String::from_utf8(out.stdout).unwrap()
    }

    #[test]
    fn excel_keeps_order_types_and_never_writes_formulas() {
        use calamine::{Data, Reader, Xlsx};
        let bytes = render(OutputFormat::Xlsx, &[result("a.pdf", 3)]).unwrap();
        let mut book: Xlsx<_> = Xlsx::new(Cursor::new(bytes)).unwrap();
        assert_eq!(book.sheet_names(), ["Fields", "EMI schedule  all"]);
        let fields = book.worksheet_range("Fields").unwrap();
        assert_eq!(fields[(2, 1)], Data::String("000123456789".into()));
        let table = book.worksheet_range("EMI schedule  all").unwrap();
        assert_eq!(table[(0, 2)], Data::String("Principal".into()));
        assert_eq!(table[(1, 2)], Data::Float(12345.5));
        assert_eq!(
            table[(1, 3)],
            Data::String("=HYPERLINK(\"http://x\")".into())
        );
        assert!(
            book.worksheet_formula("EMI schedule  all")
                .unwrap()
                .is_empty()
        );

        // A batch shares one sheet per table and names the file on each row.
        let bytes = render(
            OutputFormat::Xlsx,
            &[result("a.pdf", 2), result("b.pdf", 2)],
        )
        .unwrap();
        let mut book: Xlsx<_> = Xlsx::new(Cursor::new(bytes)).unwrap();
        assert_eq!(book.sheet_names()[0], "Documents");
        let table = book.worksheet_range("EMI schedule  all").unwrap();
        assert_eq!(table.height(), 5);
        assert_eq!(table[(4, 0)], Data::String("b.pdf".into()));
    }

    #[test]
    fn sheet_names_are_valid_and_unique() {
        let mut taken = HashSet::new();
        let long = "a very long table name that Excel would refuse";
        let first = sheet_name(long, &mut taken);
        let second = sheet_name(long, &mut taken);
        assert!(first.len() <= 31 && second.len() <= 31 && first != second);
        assert_eq!(sheet_name("[]:*", &mut taken), "Table");
        assert_eq!(sheet_name("history", &mut taken), "Table 2");
    }

    #[test]
    fn word_files_can_be_read_back() {
        let bytes = render(OutputFormat::Docx, &[result("a.pdf", 2)]).unwrap();
        assert_eq!(
            crate::filetype::detect_mime(&bytes),
            Some(crate::filetype::DOCX)
        );
        let text = crate::filetype::office_pages(crate::filetype::DOCX, &bytes).unwrap();
        assert!(text[0].contains("आशा राव & <Sons> ₹"), "{text:?}");
        assert!(text[0].contains("12,345.50"));
    }

    #[test]
    fn pdf_repeats_headers_and_admits_missing_characters() {
        let text = pages(&render(OutputFormat::Pdf, &[result("a.pdf", 200)]).unwrap());
        let count = text.split('\u{c}').filter(|p| !p.trim().is_empty()).count();
        assert!(count > 3, "{count} pages");
        assert_eq!(text.matches("Due date").count(), count);
        assert!(text.contains("<Sons> ₹") && text.contains("000123456789"));
        assert!(!text.contains("could not be shown"));

        let mut other = result("漢字.pdf", 1);
        other.entries[0].value = output_value(&"x".repeat(5000));
        let text = pages(&render(OutputFormat::Pdf, &[other]).unwrap());
        assert!(text.contains("could not be shown"));
        assert_eq!(text.matches('x').count(), 5000 + 1, "long text is not lost");
    }

    #[test]
    fn empty_results_still_make_a_file() {
        let empty = DocumentResult {
            filename: "a.pdf".into(),
            review_status: "Not reviewed".into(),
            entries: Vec::new(),
        };
        for format in OutputFormat::ALL {
            assert!(
                !render(format, std::slice::from_ref(&empty))
                    .unwrap()
                    .is_empty()
            );
        }
    }
}
