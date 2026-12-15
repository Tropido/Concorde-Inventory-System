//! ISO/IEC 15417 Code 128B encoder and French AZERTY HID keyboard normalizer.
//! Exact parity counterpart to `lib/barcode.ts` and `lib/scan.ts`.

const PATTERNS: [&str; 107] = [
    "212222", "222122", "222221", "121223", "121322", "131222", "122213", "122312", "132212",
    "221213", "221312", "231212", "112232", "122132", "122231", "113222", "123122", "123221",
    "223211", "221132", "221231", "213212", "223112", "312131", "311222", "321122", "321221",
    "312212", "322112", "322211", "212123", "212321", "232121", "111323", "131123", "131321",
    "112313", "132113", "132311", "211313", "231113", "231311", "112133", "112331", "132131",
    "113123", "113321", "133121", "313121", "211331", "231131", "213113", "213311", "213131",
    "311123", "311321", "331121", "312113", "312311", "332111", "314111", "221411", "431111",
    "111224", "111422", "121124", "121421", "141122", "141221", "112214", "112412", "122114",
    "122411", "142112", "142211", "241211", "221114", "413111", "241112", "134111", "111242",
    "121142", "121241", "114212", "124112", "124211", "411212", "421112", "421211", "212141",
    "214121", "412121", "111143", "111341", "131141", "114113", "114311", "411113", "411311",
    "113141", "114131", "311141", "411131", "211412", "211214", "211232", "2331112",
];

const START_B: usize = 104;
const STOP: usize = 106;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Code128Encoded {
    pub symbols: Vec<u8>,
    pub checksum: u8,
    pub bars: Vec<(u32, u32)>,
    pub symbol_modules: u32,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BarcodeError {
    EmptyInput,
    UnsupportedByte(u8),
}

/// Encodes printable ASCII bytes (32..=126) into ISO/IEC 15417 Code 128B.
pub fn encode_code128b(text: &str) -> Result<Code128Encoded, BarcodeError> {
    if text.is_empty() {
        return Err(BarcodeError::EmptyInput);
    }
    let bytes = text.as_bytes();
    let mut symbols = Vec::with_capacity(bytes.len() + 3);
    symbols.push(START_B as u8);
    let mut sum: usize = START_B % 103;
    for (idx, &b) in bytes.iter().enumerate() {
        if !(32..=126).contains(&b) {
            return Err(BarcodeError::UnsupportedByte(b));
        }
        let val = (b - 32) as usize;
        symbols.push(val as u8);
        sum = (sum + (val * ((idx + 1) % 103))) % 103;
    }
    let checksum = sum as u8;
    symbols.push(checksum);
    symbols.push(STOP as u8);

    let mut bars = Vec::with_capacity(symbols.len() * 3 + 1);
    let mut cursor: u32 = 0;
    for &sym in &symbols {
        let pat = PATTERNS[sym as usize].as_bytes();
        for (j, &digit) in pat.iter().enumerate() {
            let w = u32::from(digit - b'0');
            if j.is_multiple_of(2) {
                bars.push((cursor, w));
            }
            cursor += w;
        }
    }
    Ok(Code128Encoded {
        symbols,
        checksum,
        bars,
        symbol_modules: cursor,
    })
}

/// Maps US-HID barcode keystrokes received through a French AZERTY OS keyboard layout.
pub fn remap_azerty_hid(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len());
    for ch in raw.chars() {
        let mapped = match ch {
            '&' => '1',
            'é' => '2',
            '"' => '3',
            '\'' => '4',
            '(' => '5',
            '-' => '6',
            'è' => '7',
            '_' => '8',
            'ç' => '9',
            'à' => '0',
            ')' | '°' => '-',
            '§' | ':' | '!' => '/',
            'q' => 'a',
            'Q' => 'A',
            'a' => 'q',
            'A' => 'Q',
            'z' => 'w',
            'Z' => 'W',
            'w' => 'z',
            'W' => 'Z',
            ',' => 'm',
            '?' => 'M',
            other => other,
        };
        out.push(mapped);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_concorde_unit_code_with_exact_checksum_and_modules() {
        let enc = encode_code128b("CE-CHR-000412").expect("valid ASCII code");
        assert_eq!(enc.symbol_modules, 13 * 11 + 2 * 11 + 13);
        assert_eq!(enc.symbols.first(), Some(&104));
        assert_eq!(enc.symbols.last(), Some(&106));
        let mut expected = 104usize;
        for (i, &b) in "CE-CHR-000412".as_bytes().iter().enumerate() {
            expected += (b as usize - 32) * (i + 1);
        }
        assert_eq!(enc.checksum, (expected % 103) as u8);
    }

    #[test]
    fn rejects_empty_and_non_ascii() {
        assert_eq!(encode_code128b(""), Err(BarcodeError::EmptyInput));
        assert!(encode_code128b("CE-CHR-é").is_err());
    }

    #[test]
    fn remaps_azerty_hid_scan_strings() {
        assert_eq!(remap_azerty_hid("CE)CHR)ààà'&é"), "CE-CHR-000412");
    }
}
