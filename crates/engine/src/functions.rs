use super::*;
use std::collections::BTreeSet;

// Parser and Studio discovery share the same arity groups.
type ArityGroup = (&'static str, fn(usize) -> bool);
const GROUPS: &[ArityGroup] = &[
    ("IF INTERSECT XLOOKUP SUBSTITUTE", |n| n == 3),
    ("IFERROR COUNTIF MOD POWER", |n| n == 2),
    ("ABS ALL NOT TRIM LEN UPPER LOWER UNIQUE INT SQRT", |n| {
        n == 1
    }),
    ("ROUND LEFT RIGHT ROUNDUP ROUNDDOWN CEILING FLOOR", |n| {
        n == 1 || n == 2
    }),
    ("TEXTJOIN", |n| n >= 3),
    ("SUMIF AVERAGEIF FILTER", |n| n == 2 || n == 3),
    ("SUMIFS LOOKUP AVERAGEIFS MINIFS MAXIFS", |n| {
        n >= 3 && n % 2 == 1
    }),
    ("COUNTIFS", |n| n >= 2 && n.is_multiple_of(2)),
    ("SUM COUNT AVERAGE MIN MAX AND OR CONCAT", |_| true),
    ("MEDIAN COUNTA COUNTBLANK", |n| n > 0),
];
pub(super) fn names() -> Vec<&'static str> {
    GROUPS
        .iter()
        .flat_map(|(names, _)| names.split_whitespace())
        .collect()
}
pub(super) fn valid(name: &str, n: usize) -> Result<bool, String> {
    GROUPS
        .iter()
        .find(|(names, _)| names.split_whitespace().any(|f| f == name))
        .map(|(_, accepts)| accepts(n))
        .ok_or_else(|| format!("#UNSUPPORTED! Unsupported function {name}"))
}

fn snap(x: f64) -> f64 {
    if (x - x.round()).abs() <= 4. * f64::EPSILON * x.abs().min(1e12) {
        x.round()
    } else {
        x
    }
}
pub(super) fn math(name: &str, args: &[V]) -> ResultV {
    let x = number(&args[0])?;
    let y = args.get(1).map(number).transpose()?;
    numeric(match name {
        "INT" => x.floor(),
        "SQRT" if x < 0. => return Err("Negative square root".into()),
        "SQRT" => x.sqrt(),
        "POWER" => x.powf(y.unwrap()),
        "MOD" => {
            let m = y.unwrap();
            if m == 0. {
                return Err("Division by zero".into());
            }
            let r = x % m;
            if r != 0. && r.signum() != m.signum() {
                r + m
            } else {
                r
            }
        }
        "CEILING" | "FLOOR" => {
            let step = y.unwrap_or(1.);
            if step <= 0. {
                return Err("Use a positive multiple".into());
            }
            let q = snap(x / step);
            step * if name == "CEILING" {
                q.ceil()
            } else {
                q.floor()
            }
        }
        _ => {
            let scale = 10f64.powi(y.unwrap_or(0.).clamp(-15., 15.) as i32);
            let n = snap(x.abs() * scale);
            x.signum()
                * (if name == "ROUNDUP" {
                    n.ceil()
                } else {
                    n.floor()
                })
                / scale
        }
    })
}
pub(super) fn string(v: &V) -> Result<String, String> {
    match v {
        V::Null => Ok(String::new()),
        V::String(s) => Ok(s.clone()),
        V::Number(n) => Ok(n.as_f64().unwrap().to_string()),
        V::Bool(b) => Ok(if *b { "TRUE" } else { "FALSE" }.into()),
        _ => Err("Expected a single value".into()),
    }
}

pub(super) fn bounded(value: String) -> ResultV {
    if value.len() > 65536 {
        return Err("Text result too long".into());
    }
    Ok(V::String(value))
}

pub(super) fn strings(name: &str, args: &[V]) -> ResultV {
    let first = string(&args[0])?;
    match name {
        "UPPER" => bounded(first.to_uppercase()),
        "LOWER" => bounded(first.to_lowercase()),
        "LEN" => Ok(json!(first.chars().count())),
        "TRIM" => bounded(first.split_whitespace().collect::<Vec<_>>().join(" ")),
        "LEFT" | "RIGHT" => {
            let n = args.get(1).map(number).transpose()?.unwrap_or(1.);
            if n < 0. {
                return Err("Expected a positive length".into());
            }
            let len = first.chars().count();
            let start = if name == "RIGHT" {
                len.saturating_sub(n as usize)
            } else {
                0
            };
            bounded(first.chars().skip(start).take(n as usize).collect())
        }
        "SUBSTITUTE" => {
            let old = string(&args[1])?;
            let new = string(&args[2])?;
            if old.is_empty() {
                return bounded(first);
            }
            if first.len().saturating_add(
                first
                    .matches(&old)
                    .count()
                    .saturating_mul(new.len().saturating_sub(old.len())),
            ) > 65536
            {
                return Err("Text result too long".into());
            }
            bounded(first.replace(&old, &new))
        }
        _ => unreachable!(),
    }
}

pub(super) fn key(v: &V) -> Result<String, String> {
    Ok(string(v)?.to_lowercase())
}
pub(super) fn unique(values: Vec<V>) -> ResultV {
    let mut seen = BTreeSet::new();
    let mut result = vec![];
    for v in values {
        if seen.insert(key(&v)?) {
            result.push(v)
        }
    }
    Ok(V::Array(result))
}

fn matches(value: &V, criterion: &V) -> Result<bool, String> {
    if let Some(s) = criterion.as_str() {
        for op in ["<>", "<=", ">=", "<", ">", "="] {
            if let Some(rhs) = s.strip_prefix(op) {
                if op == "<>" || op == "=" {
                    return Ok((key(value)? == rhs.to_lowercase()) == (op == "="));
                }
                return boolean(&binary(op, value.clone(), json!(rhs))?);
            }
        }
    }
    Ok(key(value)? == key(criterion)?)
}

fn array(v: &V) -> Result<&[V], String> {
    v.as_array()
        .map(Vec::as_slice)
        .ok_or_else(|| "Expected a column, row or range".into())
}

// Keep the arrays aligned while evaluating criteria. Flattening the arguments
// like SUM would lose the association between a match and its result.
pub(super) fn select(name: &str, args: &[V]) -> ResultV {
    let mut pairs = Vec::new();
    let result = match name {
        "SUMIF" | "COUNTIF" | "AVERAGEIF" => {
            pairs.push((array(&args[0])?, &args[1]));
            array(args.get(2).unwrap_or(&args[0]))?
        }
        "XLOOKUP" => {
            pairs.push((array(&args[1])?, &args[0]));
            array(&args[2])?
        }
        "FILTER" => {
            pairs.push((array(&args[1])?, args.get(2).unwrap_or(&V::Bool(true))));
            array(&args[0])?
        }
        _ => {
            let start = usize::from(name != "COUNTIFS");
            for pair in args[start..].as_chunks::<2>().0 {
                pairs.push((array(&pair[0])?, &pair[1]));
            }
            array(&args[0])?
        }
    };
    if pairs.iter().any(|(values, _)| values.len() != result.len()) {
        return Err("Ranges must have the same length".into());
    }
    let mut hits = Vec::new();
    'row: for (i, value) in result.iter().enumerate() {
        for (values, criterion) in &pairs {
            let yes = if matches!(name, "LOOKUP" | "XLOOKUP" | "FILTER") {
                key(&values[i])? == key(criterion)?
            } else {
                matches(&values[i], criterion)?
            };
            if !yes {
                continue 'row;
            }
        }
        hits.push(value.clone());
    }
    match name {
        "LOOKUP" | "XLOOKUP" => one(hits),
        "FILTER" => Ok(V::Array(hits)),
        "COUNTIF" | "COUNTIFS" => Ok(json!(hits.len())),
        _ => {
            let mut sum: f64 = 0.;
            let mut count = 0;
            for hit in hits {
                if !hit.is_null() && hit != "" {
                    let x = number(&hit)?;
                    sum = match name {
                        "MINIFS" if count > 0 => sum.min(x),
                        "MAXIFS" if count > 0 => sum.max(x),
                        "MINIFS" | "MAXIFS" => x,
                        _ => sum + x,
                    };
                    count += 1;
                }
            }
            if name.starts_with("AVERAGE") && count > 0 {
                sum /= count as f64
            }
            numeric(sum)
        }
    }
}
pub(super) fn one(mut items: Vec<V>) -> ResultV {
    match items.len() {
        0 => Err("#N/A · No match".into()),
        1 => Ok(items.pop().unwrap()),
        _ => Err("#MULTIPLE! · More than one match".into()),
    }
}
