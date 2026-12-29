//! Text extraction for formats that predate Office Open XML: Word 97-2003
//! (.doc), Excel 97-2003 (.xls) and Rich Text (.rtf). All of it runs on
//! untrusted bytes, so every offset is checked and memory use is bounded.

use std::io::{Cursor, Read};

use calamine::{Data, Reader as _, Xls};
use cfb::CompoundFile;

pub const OLE_MAGIC: &[u8] = &[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];

/// The spreadsheet reader allocates every cell between the first and the last
/// used one, so a tiny file can ask for gigabytes.
const MAX_XLS_CELLS: u64 = 5_000_000;

#[derive(Debug, PartialEq, Eq)]
pub enum OleKind {
    Word,
    Excel,
    /// An Office file that needs a password.
    Encrypted,
}

pub fn ole_kind(bytes: &[u8]) -> Option<OleKind> {
    let file = CompoundFile::open(Cursor::new(bytes)).ok()?;
    if file.is_stream("/EncryptedPackage") {
        Some(OleKind::Encrypted)
    } else if file.is_stream("/WordDocument") {
        Some(OleKind::Word)
    } else if file.is_stream("/Workbook") || file.is_stream("/Book") {
        Some(OleKind::Excel)
    } else {
        None
    }
}

/// No honest stream is longer than the file it is in.
fn stream(
    file: &mut CompoundFile<Cursor<&[u8]>>,
    name: &str,
    limit: usize,
) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    file.open_stream(name)
        .map_err(damaged)?
        .take(limit as u64)
        .read_to_end(&mut out)
        .map_err(damaged)?;
    Ok(out)
}

fn damaged(err: impl std::fmt::Display) -> String {
    format!("The file is damaged or password-protected and could not be read ({err}).")
}

fn u16_at(data: &[u8], at: usize) -> Option<u16> {
    Some(u16::from_le_bytes(
        data.get(at..at.checked_add(2)?)?.try_into().ok()?,
    ))
}

fn u32_at(data: &[u8], at: usize) -> Option<u32> {
    Some(u32::from_le_bytes(
        data.get(at..at.checked_add(4)?)?.try_into().ok()?,
    ))
}

/// Word stores text in pieces; the piece table says where each one is and
/// whether it uses one or two bytes per character.
pub fn doc_text(bytes: &[u8]) -> Result<String, String> {
    let mut file = CompoundFile::open(Cursor::new(bytes)).map_err(damaged)?;
    let main = stream(&mut file, "/WordDocument", bytes.len())?;
    let old = || damaged("unsupported Word version");
    let flags = u16_at(&main, 0x0A).ok_or_else(old)?;
    if flags & 0x0100 != 0 {
        return Err(
            "The Word file is password-protected. Remove the password and upload it again.".into(),
        );
    }
    // Word 97 and later.
    if u16_at(&main, 0x02).ok_or_else(old)? < 0x00C1 {
        return Err(
            "This Word file is too old to read. Save it as .docx or PDF and upload it again."
                .into(),
        );
    }
    let table = stream(
        &mut file,
        if flags & 0x0200 != 0 {
            "/1Table"
        } else {
            "/0Table"
        },
        bytes.len(),
    )?;
    let start = u32_at(&main, 0x01A2).ok_or_else(old)? as usize;
    let size = u32_at(&main, 0x01A6).ok_or_else(old)? as usize;
    let clx = start
        .checked_add(size)
        .and_then(|end| table.get(start..end))
        .ok_or_else(old)?;

    let mut at = 0;
    while clx.get(at) == Some(&1) {
        at += 3 + u16_at(clx, at + 1).ok_or_else(old)? as usize;
    }
    if clx.get(at) != Some(&2) {
        return Err(old());
    }
    let pieces = clx.get(at + 5..).ok_or_else(old)?;
    let length = (u32_at(clx, at + 1).ok_or_else(old)? as usize).min(pieces.len());
    let count = length.saturating_sub(4) / 12;

    let mut raw = String::new();
    for i in 0..count {
        let (Some(from), Some(to), Some(fc)) = (
            u32_at(pieces, i * 4),
            u32_at(pieces, i * 4 + 4),
            u32_at(pieces, (count + 1) * 4 + i * 8 + 2),
        ) else {
            break;
        };
        let chars = to.saturating_sub(from) as usize;
        let narrow = fc & 0x4000_0000 != 0;
        let offset = (fc & 0x3FFF_FFFF) as usize;
        let (offset, wanted) = if narrow {
            (offset / 2, chars)
        } else {
            (offset, chars.saturating_mul(2))
        };
        let Some(rest) = main.get(offset..) else {
            break;
        };
        let part = &rest[..wanted.min(rest.len())];
        let encoding = if narrow {
            encoding_rs::WINDOWS_1252
        } else {
            encoding_rs::UTF_16LE
        };
        raw.push_str(&encoding.decode_without_bom_handling(part).0);
        // Overlapping pieces could repeat the same bytes without end.
        if raw.len() > crate::filetype::MAX_TEXT_BYTES {
            break;
        }
    }

    let mut out = String::with_capacity(raw.len());
    let mut code_depth = 0usize;
    let mut chars = raw.chars().peekable();
    while let Some(c) = chars.next() {
        match c {
            // Field codes such as PAGE or HYPERLINK; only their result is text.
            '\u{13}' => code_depth += 1,
            '\u{14}' | '\u{15}' => code_depth = code_depth.saturating_sub(1),
            _ if code_depth > 0 => {}
            // One mark ends a cell; a second one ends the row.
            '\u{7}' if chars.peek() == Some(&'\u{7}') => {
                chars.next();
                out.push('\n');
            }
            '\u{7}' => out.push('\t'),
            '\r' | '\u{b}' | '\u{c}' => out.push('\n'),
            '\u{1e}' => out.push('-'),
            '\t' | '\n' => out.push(c),
            c if c.is_control() => {}
            c => out.push(c),
        }
    }
    Ok(out)
}

/// Adds up the area of every sheet from its cell records, before the reader
/// allocates anything.
fn xls_area(book: &[u8]) -> u64 {
    let (mut total, mut rows, mut columns) = (0u64, 0u64, 0u64);
    let mut at = 0;
    while let (Some(kind), Some(size)) = (u16_at(book, at), u16_at(book, at + 2)) {
        match kind {
            0x0809 => {
                total += rows * columns;
                (rows, columns) = (0, 0);
            }
            0x0006 | 0x0201 | 0x0203 | 0x0204 | 0x0205 | 0x027E | 0x00BD | 0x00BE | 0x00D6
            | 0x00FD => {
                if let (Some(row), Some(column)) = (u16_at(book, at + 4), u16_at(book, at + 6)) {
                    // Multi-cell records end with their last column.
                    let last = if matches!(kind, 0x00BD | 0x00BE) {
                        u16_at(book, at + 2 + size as usize)
                            .unwrap_or(column)
                            .max(column)
                    } else {
                        column
                    };
                    rows = rows.max(row as u64 + 1);
                    columns = columns.max(last as u64 + 1);
                }
            }
            _ => {}
        }
        at += 4 + size as usize;
    }
    total + rows * columns
}

pub fn xls_sheets(bytes: &[u8]) -> Result<Vec<String>, String> {
    let mut file = CompoundFile::open(Cursor::new(bytes)).map_err(damaged)?;
    let name = if file.is_stream("/Workbook") {
        "/Workbook"
    } else {
        "/Book"
    };
    if xls_area(&stream(&mut file, name, bytes.len())?) > MAX_XLS_CELLS {
        return Err(
            "The spreadsheet is too large to read. Save it as .xlsx or CSV and upload it again."
                .into(),
        );
    }
    let mut book: Xls<_> = Xls::new(Cursor::new(bytes)).map_err(damaged)?;
    let mut sheets = Vec::new();
    for (name, range) in book.worksheets() {
        let mut text = format!("Sheet: {name}\n");
        for row in range.rows() {
            let cells: Vec<String> = row
                .iter()
                .map(|cell| match cell {
                    Data::Empty => String::new(),
                    Data::DateTime(d) => crate::filetype::date_text(d),
                    other => other.to_string(),
                })
                .collect();
            text.push_str(cells.join("\t").trim_end());
            text.push('\n');
            if text.len() > crate::filetype::MAX_TEXT_BYTES {
                break;
            }
        }
        sheets.push(text);
    }
    Ok(sheets)
}

/// Rich Text is ASCII markup. Groups that hold fonts, styles or pictures are
/// skipped; everything else is text.
pub fn rtf_text(bytes: &[u8]) -> String {
    const HIDDEN: [&str; 16] = [
        "fonttbl",
        "colortbl",
        "stylesheet",
        "info",
        "pict",
        "object",
        "themedata",
        "datastore",
        "listtable",
        "listoverridetable",
        "rsidtbl",
        "generator",
        "latentstyles",
        "filetbl",
        "revtbl",
        "xmlnstbl",
    ];
    #[derive(Clone, Copy)]
    struct Group {
        hidden: bool,
        /// Characters to drop after each `\u`, for readers without Unicode.
        fallback: usize,
    }
    let mut out = String::new();
    let mut groups = vec![Group {
        hidden: false,
        fallback: 1,
    }];
    let mut encoding = encoding_rs::WINDOWS_1252;
    let mut pending: Vec<u8> = Vec::new();
    let mut surrogate: Option<u16> = None;
    let mut skip = 0usize;
    let mut at = 0;

    macro_rules! flush {
        () => {
            if !pending.is_empty() {
                out.push_str(&encoding.decode_without_bom_handling(&pending).0);
                pending.clear();
            }
        };
    }
    while at < bytes.len() {
        let group = *groups.last().expect("the outer group is never removed");
        match bytes[at] {
            b'{' => {
                flush!();
                groups.push(group);
                skip = 0;
                at += 1;
            }
            b'}' => {
                flush!();
                if groups.len() > 1 {
                    groups.pop();
                }
                skip = 0;
                at += 1;
            }
            b'\\' => {
                at += 1;
                let Some(&next) = bytes.get(at) else { break };
                if next == b'\'' {
                    let value = bytes
                        .get(at + 1..at + 3)
                        .and_then(|h| std::str::from_utf8(h).ok())
                        .and_then(|h| u8::from_str_radix(h, 16).ok());
                    at += 3;
                    if skip > 0 {
                        skip -= 1;
                    } else if let (Some(value), false) = (value, group.hidden) {
                        pending.push(value);
                    }
                    continue;
                }
                if !next.is_ascii_alphabetic() {
                    at += 1;
                    flush!();
                    match next {
                        b'*' => groups.last_mut().expect("group").hidden = true,
                        _ if group.hidden => {}
                        b'~' => out.push('\u{a0}'),
                        b'_' => out.push('-'),
                        b'\\' | b'{' | b'}' => out.push(next as char),
                        b'\r' | b'\n' => out.push('\n'),
                        _ => {}
                    }
                    continue;
                }
                let start = at;
                while bytes.get(at).is_some_and(u8::is_ascii_alphabetic) {
                    at += 1;
                }
                let word = std::str::from_utf8(&bytes[start..at]).unwrap_or_default();
                let digits = at;
                if bytes.get(at) == Some(&b'-') {
                    at += 1;
                }
                while bytes.get(at).is_some_and(u8::is_ascii_digit) {
                    at += 1;
                }
                let number: Option<i64> = std::str::from_utf8(&bytes[digits..at])
                    .ok()
                    .and_then(|n| n.parse().ok());
                if bytes.get(at) == Some(&b' ') {
                    at += 1;
                }
                if HIDDEN.contains(&word) {
                    groups.last_mut().expect("group").hidden = true;
                    continue;
                }
                match (word, number) {
                    ("ansicpg", Some(page)) => {
                        let label = format!("windows-{page}");
                        if let Some(found) = encoding_rs::Encoding::for_label(label.as_bytes()) {
                            encoding = found;
                        }
                    }
                    ("uc", Some(n)) => {
                        groups.last_mut().expect("group").fallback = n.clamp(0, 16) as usize;
                    }
                    ("bin", Some(n)) => at = at.saturating_add(n.max(0) as usize),
                    _ if group.hidden => {}
                    ("u", Some(n)) => {
                        flush!();
                        let unit = n as u16;
                        match (surrogate.take(), unit) {
                            (Some(high), 0xDC00..=0xDFFF) => {
                                out.extend(char::decode_utf16([high, unit]).flatten());
                            }
                            (_, 0xD800..=0xDBFF) => surrogate = Some(unit),
                            _ => out.extend(char::from_u32(unit as u32)),
                        }
                        skip = group.fallback;
                    }
                    ("par" | "line" | "row" | "sect" | "page", _) => {
                        flush!();
                        out.push('\n');
                    }
                    ("tab" | "cell" | "nestcell", _) => {
                        flush!();
                        out.push('\t');
                    }
                    ("emdash", _) => out.push('—'),
                    ("endash", _) => out.push('–'),
                    ("lquote", _) => out.push('‘'),
                    ("rquote", _) => out.push('’'),
                    ("ldblquote", _) => out.push('“'),
                    ("rdblquote", _) => out.push('”'),
                    ("bullet", _) => out.push('•'),
                    _ => flush!(),
                }
            }
            b'\r' | b'\n' => at += 1,
            byte => {
                at += 1;
                if skip > 0 {
                    skip -= 1;
                } else if !group.hidden {
                    pending.push(byte);
                }
            }
        }
        if out.len() > crate::filetype::MAX_TEXT_BYTES {
            break;
        }
    }
    if !pending.is_empty() {
        out.push_str(&encoding.decode_without_bom_handling(&pending).0);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rtf_keeps_text_tables_and_unicode() {
        let rtf =
            br"{\rtf1\ansi\ansicpg1252{\fonttbl{\f0 Arial;}}{\*\generator X;}{\info{\title Hidden}}
\pard Borrower:\tab Jos\'e9 {\b Rao}\par Rate \u8377?500 \{ok\}\par
\trowd Due\cell EMI\cell\row 5 Jan\cell 1,200\cell\row}";
        assert_eq!(
            rtf_text(rtf),
            "Borrower:\tJosé Rao\nRate ₹500 {ok}\nDue\tEMI\t\n5 Jan\t1,200\t\n"
        );
        // Broken markup must not panic.
        for bad in [
            &b"{\\rtf1\\"[..],
            b"{\\rtf1}}}}\\'",
            b"{\\rtf1\\bin99999999999999 x",
            b"\\u-1",
        ] {
            rtf_text(bad);
        }
    }

    #[test]
    fn sheet_area_is_counted_from_cell_records() {
        let record = |kind: u16, data: &[u16]| {
            let mut out = kind.to_le_bytes().to_vec();
            out.extend((data.len() as u16 * 2).to_le_bytes());
            data.iter().for_each(|d| out.extend(d.to_le_bytes()));
            out
        };
        let sheet = [
            record(0x0809, &[0x0600]),
            record(0x0203, &[0, 0, 0, 0, 0, 0, 0]),
            record(0x0203, &[65_535, 255, 0, 0, 0, 0, 0]),
        ]
        .concat();
        assert_eq!(xls_area(&sheet), 65_536 * 256);
        assert_eq!(xls_area(&sheet.repeat(3)), 3 * 65_536 * 256);
        assert_eq!(xls_area(&record(0x00BD, &[4, 0, 0, 0, 0, 9])), 50);
        assert_eq!(xls_area(b"\x09"), 0);
    }

    #[test]
    fn damaged_files_are_refused() {
        assert_eq!(ole_kind(OLE_MAGIC), None);
        assert!(doc_text(b"nothing").is_err());
        assert!(xls_sheets(b"nothing").is_err());
    }

    #[test]
    fn real_word_and_excel_97_files_are_read() {
        let doc = include_bytes!("../tests/fixtures/stmt.doc");
        assert_eq!(ole_kind(doc), Some(OleKind::Word));
        let text = doc_text(doc).unwrap();
        assert!(
            text.contains("Borrower: Asha Rao – ₹5,00,000 loan"),
            "{text}"
        );
        assert!(text.contains("2026-01-05\t12,345.50"), "{text}");
        assert!(text.contains("End of statement"), "{text}");
        let xls = include_bytes!("../tests/fixtures/sched.xls");
        assert_eq!(ole_kind(xls), Some(OleKind::Excel));
        let sheets = xls_sheets(xls).unwrap();
        assert!(sheets[0].contains("2026-01-05\t12345.5"), "{sheets:?}");
        // Cutting or damaging a file anywhere gives an error or less text,
        // never a panic.
        for file in [&doc[..], &xls[..]] {
            for at in (0..file.len()).step_by(97) {
                let mut bad = file.to_vec();
                bad[at] ^= 0xFF;
                for bytes in [&bad[..], &file[..at]] {
                    let _ = ole_kind(bytes);
                    let _ = doc_text(bytes);
                    let _ = xls_sheets(bytes);
                }
            }
        }
    }
}
