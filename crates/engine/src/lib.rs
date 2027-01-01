//! Pure engine. References have already been bound to IDs by the authoring compiler.
//! Expressions are parsed as data. Neither the source nor its values are executable code.
mod functions;
mod tables;
use serde_json::{json, Value as V};
use std::collections::BTreeMap;
type ResultV = Result<V, String>;
fn list(v: &V) -> &[V] {
    v.as_array().map(Vec::as_slice).unwrap_or_default()
}
fn text(v: &V) -> &str {
    v.as_str().unwrap_or("")
}
fn number(v: &V) -> Result<f64, String> {
    if v.is_null() || v == "" {
        return Ok(0.);
    }
    v.as_f64()
        .or_else(|| text(v).parse().ok())
        .filter(|n| n.is_finite())
        .ok_or("Expected a number".into())
}
fn numeric(n: f64) -> ResultV {
    if n.is_finite() {
        Ok(json!(n))
    } else {
        Err("Numeric overflow".into())
    }
}
fn boolean(v: &V) -> Result<bool, String> {
    v.as_bool().ok_or("Expected true or false".into())
}

#[derive(Debug)]
enum Expr {
    Lit(V),
    Ref(usize),
    Op(String, Box<Expr>, Box<Expr>),
    Call(String, Vec<Expr>),
}
struct Parser<'a> {
    s: &'a str,
    count: usize,
}
impl<'a> Parser<'a> {
    fn take(&mut self, t: &str) -> bool {
        self.s = self.s.trim_start();
        if let Some(s) = self.s.strip_prefix(t) {
            self.s = s;
            true
        } else {
            false
        }
    }
    fn word(&mut self, test: impl Fn(char) -> bool) -> &'a str {
        let n = self.s.find(|c| !test(c)).unwrap_or(self.s.len());
        let (a, b) = self.s.split_at(n);
        self.s = b;
        a
    }
    fn parse(&mut self, min: usize) -> Result<Expr, String> {
        self.count += 1;
        if self.count > 128 {
            return Err("Formula too complex".into());
        }
        let mut l = if self.take("(") {
            let e = self.parse(0)?;
            if !self.take(")") {
                return Err("Missing )".into());
            }
            e
        } else if self.take("-") {
            Expr::Op(
                "-".into(),
                Box::new(Expr::Lit(json!(0))),
                Box::new(self.parse(6)?),
            )
        } else if self.take("+") {
            self.parse(6)?
        } else if self.take("@") {
            Expr::Ref(
                self.word(|c| c.is_ascii_digit())
                    .parse()
                    .map_err(|_| "Invalid reference")?,
            )
        } else if self.take("\"") {
            let mut s = String::new();
            loop {
                s.push_str(self.word(|c| c != '"'));
                if !self.take("\"") {
                    return Err("Missing quote".into());
                }
                if !self.s.starts_with('"') {
                    break;
                }
                self.s = &self.s[1..];
                s.push('"')
            }
            Expr::Lit(V::String(s))
        } else if self.s.starts_with(|c: char| c.is_ascii_digit() || c == '.') {
            Expr::Lit(numeric(
                self.word(|c| c.is_ascii_digit() || c == '.')
                    .parse()
                    .map_err(|_| "Invalid number")?,
            )?)
        } else {
            let name = self
                .word(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.'))
                .to_ascii_uppercase();
            match name.as_str() {
                "TRUE" | "FALSE" => Expr::Lit(json!(name == "TRUE")),
                _ => {
                    if !self.take("(") {
                        return Err("Expected a value or reference".into());
                    }
                    functions::valid(&name, 0)?;
                    let mut args = vec![self.parse(0)?];
                    while self.take(",") {
                        args.push(self.parse(0)?)
                    }
                    if !self.take(")") {
                        return Err("Missing )".into());
                    }
                    let valid = functions::valid(&name, args.len())?;
                    if !valid {
                        return Err(format!("Wrong argument count for {name}"));
                    }
                    Expr::Call(name, args)
                }
            }
        };
        loop {
            self.s = self.s.trim_start();
            let Some(op) = [
                "<>", ">=", "<=", "=", ">", "<", "&", "+", "-", "*", "/", "^",
            ]
            .into_iter()
            .find(|o| self.s.starts_with(o)) else {
                break;
            };
            let p = match op {
                "&" => 2,
                "+" | "-" => 3,
                "*" | "/" => 4,
                "^" => 5,
                _ => 1,
            };
            if p < min {
                break;
            }
            self.take(op);
            l = Expr::Op(
                op.into(),
                Box::new(l),
                Box::new(self.parse(p + usize::from(op != "^"))?),
            );
        }
        Ok(l)
    }
}
fn parse(src: &str) -> Result<Expr, String> {
    if src.len() > 2048 {
        return Err("Formula too long".into());
    }
    let mut p = Parser { s: src, count: 0 };
    let expr = p.parse(0)?;
    if !p.s.trim().is_empty() {
        return Err("Unexpected characters in formula".into());
    }
    Ok(expr)
}
fn binary(op: &str, a: V, b: V) -> ResultV {
    if let V::Array(items) = a {
        if b.is_array() || !matches!(op, "=" | "<>" | "<" | ">" | "<=" | ">=") {
            return Err("Expected a scalar comparison".into());
        }
        return items
            .into_iter()
            .map(|v| scalar_binary(op, &v, &b))
            .collect();
    }
    scalar_binary(op, &a, &b)
}
fn scalar_binary(op: &str, a: &V, b: &V) -> ResultV {
    if op == "&" {
        return functions::bounded(functions::string(a)? + &functions::string(b)?);
    }
    if matches!(op, "=" | "<>") {
        let equal = if a.is_number() && b.is_number() {
            a.as_f64() == b.as_f64()
        } else {
            a == b
        };
        return Ok(json!(equal == (op == "=")));
    }
    let (x, y) = (number(a)?, number(b)?);
    match op {
        "+" => numeric(x + y),
        "-" => numeric(x - y),
        "*" => numeric(x * y),
        "/" if y == 0. => Err("Division by zero".into()),
        "/" => numeric(x / y),
        "^" => numeric(x.powf(y)),
        "<" => Ok(json!(x < y)),
        ">" => Ok(json!(x > y)),
        "<=" => Ok(json!(x <= y)),
        _ => Ok(json!(x >= y)),
    }
}
struct Engine<'a> {
    instances: &'a [V],
    form_count: usize,
    schemas: &'a [V],
    vars: &'a [V],
    cache: BTreeMap<(usize, String), ResultV>,
    stack: Vec<String>,
    indexes: tables::Indexes,
    budget: usize,
}
impl<'a> Engine<'a> {
    fn schema(&self, i: usize) -> Option<&'a V> {
        self.schemas
            .iter()
            .find(|s| s["id"] == self.instances[i]["schemaId"])
    }
    fn value(&mut self, i: usize, c: &V) -> ResultV {
        let key = (i, text(&c["id"]).to_string());
        if let Some(v) = self.cache.get(&key) {
            if matches!(v,Err(msg) if msg=="visiting") {
                return Err(format!(
                    "#CYCLE! Circular reference · {}",
                    self.stack.join(" → ")
                ));
            }
            return v.clone();
        }
        if self.stack.len() >= 48 {
            return Err("Too many nested references".into());
        }
        self.cache.insert(key.clone(), Err("visiting".into()));
        let schema = self.schema(i).ok_or("Missing schema")?;
        self.stack.push(format!(
            "{}.{}",
            text(&schema["name"]),
            c["name"].as_str().unwrap_or("cell")
        ));
        let r = if c["rules"]["value"].is_object() {
            self.rule(i, &c["rules"]["value"])
        } else {
            Ok(self.instances[i]["values"]
                .get(&key.1)
                .unwrap_or(&c["value"])
                .clone())
        };
        self.stack.pop();
        self.cache.insert(key, r.clone());
        r
    }
    fn reference(&mut self, i: usize, r: &V) -> ResultV {
        if let Some(name) = r["unresolved"].as_str() {
            return Err(format!("#NAME? Unknown name {name}"));
        }
        if let Some(address) = r["external"].as_str() {
            return Err(format!("#REF! Review pasted reference {address}"));
        }
        if r["table"].is_string() {
            return self.table_ref(r);
        }
        if r["area"].is_object() || r["range"].is_string() {
            return self.range_values(i, r);
        }
        if let Some(id) = r["variable"].as_str() {
            return self
                .vars
                .iter()
                .find(|v| v["id"] == id)
                .map(|v| v["value"].clone())
                .ok_or("Unknown variable".into());
        }
        if !r.is_object() {
            return Err("Broken reference".into());
        }
        let mut items = vec![];
        let local = r["schema"].is_null() && r["category"].is_null();
        if local && i >= self.instances.len() {
            return Err("No current instance".into());
        }
        let indices = if local { i..i + 1 } else { 0..self.form_count };
        for j in indices {
            if !r["schema"].is_null() && self.instances[j]["schemaId"] != r["schema"] {
                continue;
            }
            self.spend()?;
            let s = self.schema(j).ok_or("Missing schema")?;
            if !r["category"].is_null() && s["categoryId"] != r["category"] {
                continue;
            }
            let c = list(&s["cells"])
                .iter()
                .find(|c| {
                    c["id"].is_string()
                        && (if r["field"].is_string() {
                            c["fieldId"] == r["field"]
                        } else {
                            c["id"] == r["cell"]
                        })
                })
                .ok_or("Missing referenced field")?;
            items.push(self.value(j, c)?);
        }
        if r["all"] == true || r["category"].is_string() {
            Ok(V::Array(items))
        } else if items.len() > 1 {
            Err("Multiple instances. Use ALL and an aggregate".into())
        } else {
            items.pop().ok_or("Missing instance".into())
        }
    }
    fn spend(&mut self) -> Result<(), String> {
        self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("Calculation limit reached")?;
        Ok(())
    }
    fn expr(&mut self, i: usize, e: &Expr, refs: &V) -> ResultV {
        self.spend()?;
        match e {
            Expr::Lit(v) => Ok(v.clone()),
            Expr::Ref(n) => self.reference(i, &refs[*n]),
            Expr::Op(op, a, b) => binary(op, self.expr(i, a, refs)?, self.expr(i, b, refs)?),
            Expr::Call(f, args) => {
                if f == "IF" {
                    let use_first = boolean(&self.expr(i, &args[0], refs)?)?;
                    return self.expr(i, &args[if use_first { 1 } else { 2 }], refs);
                }
                match f.as_str() {
                    "IFERROR" => {
                        return match self.expr(i, &args[0], refs) {
                            Ok(v) => Ok(v),
                            Err(msg)
                                if msg.starts_with("#CYCLE!")
                                    || msg.contains("limit")
                                    || msg.contains("nested references") =>
                            {
                                Err(msg)
                            }
                            Err(_) => self.expr(i, &args[1], refs),
                        }
                    }
                    "CEILING" | "FLOOR" | "INT" | "SQRT" | "POWER" | "ROUNDUP" | "ROUNDDOWN"
                    | "MOD" => {
                        let values = args
                            .iter()
                            .map(|a| self.expr(i, a, refs))
                            .collect::<Result<Vec<_>, _>>()?;
                        return functions::math(f, &values);
                    }
                    "INTERSECT" => return self.intersect(i, args, refs),
                    "LOOKUP" | "XLOOKUP" => {
                        if let Some(value) = self.lookup(i, f, args, refs)? {
                            return Ok(value);
                        }
                    }
                    _ => {}
                }
                if matches!(
                    f.as_str(),
                    "SUMIF"
                        | "SUMIFS"
                        | "MINIFS"
                        | "MAXIFS"
                        | "AVERAGEIF"
                        | "AVERAGEIFS"
                        | "COUNTIF"
                        | "COUNTIFS"
                        | "LOOKUP"
                        | "XLOOKUP"
                        | "FILTER"
                        | "UPPER"
                        | "LOWER"
                        | "LEN"
                        | "LEFT"
                        | "RIGHT"
                        | "TRIM"
                        | "SUBSTITUTE"
                ) {
                    let values = args
                        .iter()
                        .map(|a| self.expr(i, a, refs))
                        .collect::<Result<Vec<_>, _>>()?;
                    if matches!(
                        f.as_str(),
                        "UPPER" | "LOWER" | "LEN" | "LEFT" | "RIGHT" | "TRIM" | "SUBSTITUTE"
                    ) {
                        return functions::strings(f, &values);
                    }
                    return functions::select(f, &values);
                }
                let mut values = vec![];
                for arg in args {
                    let v = self.expr(i, arg, refs)?;
                    if let V::Array(a) = v {
                        values.extend(a)
                    } else {
                        values.push(v)
                    }
                }
                if f == "UNIQUE" {
                    return functions::unique(values);
                }
                if f == "CONCAT" || f == "TEXTJOIN" {
                    let mut result = String::new();
                    let mut values = values.iter();
                    let (delimiter, skip) = if f == "TEXTJOIN" {
                        (
                            functions::string(values.next().ok_or("Missing delimiter")?)?,
                            boolean(values.next().ok_or("Missing flag")?)?,
                        )
                    } else {
                        (String::new(), false)
                    };
                    let mut first = true;
                    for v in values {
                        let value = functions::string(v)?;
                        if skip && value.is_empty() {
                            continue;
                        }
                        if !first {
                            result.push_str(&delimiter)
                        }
                        first = false;
                        result.push_str(&value);
                        if result.len() > 65536 {
                            return Err("Text result too long".into());
                        }
                    }
                    return Ok(json!(result));
                }
                if f == "ALL" {
                    return Ok(V::Array(values));
                }
                if f == "COUNTBLANK" {
                    return Ok(json!(values
                        .iter()
                        .filter(|v| v.is_null() || *v == "")
                        .count()));
                }
                if f == "COUNT" || f == "COUNTA" {
                    return Ok(json!(values
                        .iter()
                        .filter(|v| !v.is_null() && *v != "")
                        .count()));
                }
                if f == "AND" || f == "OR" {
                    let and = f == "AND";
                    for v in values {
                        if boolean(&v)? != and {
                            return Ok(json!(!and));
                        }
                    }
                    return Ok(json!(and));
                }
                if f == "NOT" {
                    return Ok(json!(!boolean(
                        values.first().ok_or("Expected one value")?
                    )?));
                }
                if f == "ROUND" || f == "ABS" {
                    let x = number(values.first().ok_or("Missing number")?)?;
                    if f == "ABS" {
                        return numeric(x.abs());
                    }
                    let scale = 10f64.powi(
                        values
                            .get(1)
                            .map(number)
                            .transpose()?
                            .unwrap_or(0.)
                            .clamp(-15., 15.) as i32,
                    );
                    return numeric((x * scale).round() / scale);
                }
                let mut nums = values
                    .iter()
                    .filter(|v| !v.is_null() && *v != "")
                    .map(number)
                    .collect::<Result<Vec<_>, _>>()?;
                if nums.is_empty() {
                    return Ok(json!(0));
                }
                numeric(match f.as_str() {
                    "MEDIAN" => {
                        nums.sort_unstable_by(f64::total_cmp);
                        let m = nums.len() / 2;
                        nums[m].midpoint(nums[(nums.len() - 1) / 2])
                    }
                    "SUM" => nums.iter().sum(),
                    "AVERAGE" => nums.iter().sum::<f64>() / nums.len() as f64,
                    "MIN" => nums.into_iter().fold(f64::INFINITY, f64::min),
                    _ => nums.into_iter().fold(f64::NEG_INFINITY, f64::max),
                })
            }
        }
    }
    fn rule(&mut self, i: usize, r: &V) -> ResultV {
        let value = self.expression(i, r)?;
        if value.is_array() {
            Err("Use an aggregate such as SUM for a collection".into())
        } else {
            Ok(value)
        }
    }
    fn expression(&mut self, i: usize, r: &V) -> ResultV {
        if let Some(error) = r["issue"].as_str() {
            return Err(error.into());
        }
        // A broken import needs an explicit repair even inside IFERROR or a dormant IF branch.
        if let Some(address) = list(&r["refs"])
            .iter()
            .find_map(|reference| reference["external"].as_str())
        {
            return Err(format!("#REF! Review pasted reference {address}"));
        }
        let e = parse(text(&r["code"]))?;
        self.expr(i, &e, &r["refs"])
    }
    fn options(&mut self, i: usize, rule: &V) -> ResultV {
        let v = self.expression(i, rule)?;
        let items = v.as_array().ok_or("Options must return a list or range")?;
        let mut out = vec![];
        let mut seen = std::collections::BTreeSet::new();
        for item in items {
            self.spend()?;
            let label = functions::string(item)?;
            if !label.is_empty() && seen.insert(label.clone()) {
                out.push(label);
            }
        }
        Ok(json!(out))
    }
    fn run(&mut self) -> ResultV {
        let mut out = json!({"cells":{},"allowed":{},"errors":[]});
        for (i, inst) in self.instances.iter().enumerate() {
            let s = self.schema(i).ok_or("Unknown schema")?;
            for key in ["cardTitle", "cardSummary"] {
                if inst[key].is_object() {
                    match self.rule(i, &inst[key]).and_then(|v| functions::string(&v)) {
                        Ok(label) => out["cards"][text(&inst["id"])][key] = json!(label),
                        Err(msg) => out["errors"]
                            .as_array_mut()
                            .unwrap()
                            .push(json!(format!("Card: {msg}"))),
                    }
                }
            }
            for c in list(&s["cells"]) {
                let Some(id) = c["id"].as_str() else { continue };
                let mut obj = json!({});
                for key in [
                    "value", "visible", "enabled", "editable", "valid", "color", "required",
                    "options",
                ] {
                    let r = &c["rules"][key];
                    let res = if key == "value" {
                        self.value(i, c)
                    } else if key == "options" && r.is_object() {
                        self.options(i, r)
                    } else if r.is_object() {
                        self.rule(i, r)
                    } else {
                        continue;
                    };
                    let res = res.and_then(|v| match key {
                        "value" | "options" => Ok(v),
                        "color" if v.is_string() => Ok(v),
                        "color" => Err("Expected a color".into()),
                        _ => boolean(&v).map(V::Bool),
                    });
                    match res {
                        Ok(v) => obj[key] = v,
                        Err(msg) => {
                            obj["error"] = json!(format!("{key} · {msg}"));
                        }
                    }
                }
                out["cells"][text(&inst["id"])][id] = obj;
            }
        }
        for s in self.schemas {
            if s["allow"].is_object() {
                match self.rule(0, &s["allow"]).and_then(|v| boolean(&v)) {
                    Ok(v) => out["allowed"][text(&s["id"])] = json!(v),
                    Err(msg) => {
                        out["allowed"][text(&s["id"])] = json!(false);
                        out["errors"].as_array_mut().unwrap().push(json!(msg))
                    }
                }
            }
        }
        Ok(out)
    }
}
pub fn process(input: &str) -> String {
    let result = serde_json::from_str::<V>(input)
        .map_err(|_| "Invalid JSON".to_string())
        .and_then(|p| {
            if p["functions"] == true {
                return Ok(json!(functions::names()));
            }
            if let Some(code) = p["check"].as_str() {
                return parse(code).map(|_| json!(true));
            }
            Engine {
                instances: list(&p["instances"]),
                form_count: p["formCount"]
                    .as_u64()
                    .map_or(usize::MAX, |v| v as usize)
                    .min(list(&p["instances"]).len()),
                schemas: list(&p["schemas"]),
                vars: list(&p["variables"]),
                cache: BTreeMap::new(),
                stack: Vec::new(),
                indexes: BTreeMap::new(),
                budget: 500000,
            }
            .run()
        });
    result.unwrap_or_else(|e| json!({"error":e})).to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn arithmetic() {
        let mut e = Engine {
            instances: &[],
            form_count: 0,
            schemas: &[],
            vars: &[],
            cache: BTreeMap::new(),
            stack: Vec::new(),
            indexes: BTreeMap::new(),
            budget: 500,
        };
        for (s, n) in [
            ("2+3*4", 14.),
            ("ROUND(7.6)", 8.),
            ("MEDIAN(7,3,9,5)", 6.),
            ("MEDIAN(7,2,5)", 5.),
            ("CEILING(1.1,0.1)", 1.1),
            ("FLOOR(-3,2)", -4.),
            ("CEILING(-3,2)", -2.),
            ("ROUNDUP(-1.22,1)", -1.3),
            ("ROUNDDOWN(174,-1)", 170.),
            ("SQRT(25)+INT(-1.5)", 3.),
            ("MOD(-7,3)", 2.),
            ("POWER(2,3)", 8.),
            ("COUNTA(1,0,\"\")", 2.),
            ("COUNTBLANK(\"\",2)", 1.),
            ("IF(2=2,ROUND(8.127,2),1/0)", 8.13),
            ("SUM(ALL(2),3)", 5.),
        ] {
            assert_eq!(
                e.expr(0, &parse(s).unwrap(), &V::Null).unwrap().as_f64(),
                Some(n)
            );
        }
        assert!(parse("INDIRECT(1)").is_err());
        assert!(parse("1:2").is_err());
    }
    #[test]
    fn text_and_lookup_errors() {
        assert!(parse("LOG10(3)").unwrap_err().contains("#UNSUPPORTED!"));
        assert_eq!(
            binary("&", json!("Amount "), json!(3.0)).unwrap(),
            "Amount 3"
        );
        assert_eq!(
            binary(">", json!([2, 5]), json!(3)).unwrap(),
            json!([false, true])
        );
        assert!(binary("&", json!(["a", "b"]), json!("c")).is_err());
        let rows = json!(["tile", "wood", "wood"]);
        let values = json!([2, 4, 5]);
        assert_eq!(
            functions::select("LOOKUP", &[values.clone(), rows.clone(), json!("TILE")]).unwrap(),
            2
        );
        for (f, expected) in [("MINIFS", 4.), ("MAXIFS", 5.)] {
            assert_eq!(
                functions::select(f, &[values.clone(), rows.clone(), json!("wood")])
                    .unwrap()
                    .as_f64(),
                Some(expected)
            );
        }
        for (term, error) in [("stone", "#N/A"), ("wood", "#MULTIPLE!")] {
            assert!(
                functions::select("XLOOKUP", &[json!(term), rows.clone(), values.clone()])
                    .unwrap_err()
                    .contains(error)
            );
        }
    }
    #[test]
    fn cycles() {
        let res = process(
            r#"{"schemas":[{"id":"s","cells":[{"id":"c","rules":{"value":{"code":"@0","refs":[{"cell":"c"}]}}}]}],"instances":[{"schemaId":"s","id":"one"}]}"#,
        );
        assert!(res.contains("Circular"));
    }
}
