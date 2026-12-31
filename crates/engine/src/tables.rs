use super::*;
use functions::key;

pub(super) type Indexes = BTreeMap<(String, String), BTreeMap<String, Vec<usize>>>;

fn reference<'a>(e: &Expr, refs: &'a V) -> Option<&'a V> {
    if let Expr::Ref(n) = e {
        Some(&refs[*n])
    } else {
        None
    }
}
impl<'a> Engine<'a> {
    fn table(&self, id: &V) -> Result<&'a V, String> {
        self.schemas
            .iter()
            .find(|s| s["id"] == *id && s["table"] == true)
            .ok_or_else(|| "#REF! Missing table".into())
    }
    fn column(&self, id: &V, col: &V) -> Result<&'a V, String> {
        list(&self.table(id)?["cells"])
            .iter()
            .find(|c| c["id"] == *col)
            .ok_or_else(|| "#REF! Missing table column".into())
    }
    pub(super) fn table_ref(&mut self, r: &V) -> ResultV {
        let id = &r["table"];
        let table = self.table(id)?;
        if let Some(row) = r["row"].as_str() {
            let i = self
                .instances
                .iter()
                .position(|v| v["schemaId"] == *id && v["id"] == row)
                .ok_or("#REF! Missing table row")?;
            if r["column"].is_string() {
                return self.value(i, self.column(id, &r["column"])?);
            }
            return list(&table["cells"])
                .iter()
                .map(|c| self.value(i, c))
                .collect();
        }
        if !r["column"].is_string() {
            return Err("Choose a column or row".into());
        }
        let col = self.column(id, &r["column"])?;
        let mut items = Vec::new();
        for (i, inst) in self.instances.iter().enumerate() {
            if inst["schemaId"] == *id {
                self.spend()?;
                items.push(self.value(i, col)?);
            }
        }
        Ok(V::Array(items))
    }

    pub(super) fn intersect(&mut self, i: usize, args: &[Expr], refs: &V) -> ResultV {
        let r = reference(&args[0], refs).ok_or("Choose a table")?;
        let id = &r["table"];
        let table = self.table(id)?;
        let row = key(&self.expr(i, &args[1], refs)?)?;
        let column = key(&self.expr(i, &args[2], refs)?)?;
        let index = self
            .instances
            .iter()
            .position(|v| {
                v["schemaId"] == *id && !row.is_empty() && text(&v["rowName"]).to_lowercase() == row
            })
            .ok_or("#N/A · Unknown row")?;
        let col = list(&table["cells"])
            .iter()
            .find(|c| text(&c["name"]).to_lowercase() == column)
            .ok_or("#N/A · Unknown column")?;
        self.value(index, col)
    }

    // Index each searched column on first use during this calculation only.
    fn matching(&mut self, field: &V, criterion: &V) -> Result<Vec<usize>, String> {
        let id = &field["table"];
        let col = self.column(id, &field["column"])?;
        let index_key = (text(id).to_owned(), text(&col["id"]).to_owned());
        if !self.indexes.contains_key(&index_key) {
            let mut index = BTreeMap::<String, Vec<usize>>::new();
            for (j, inst) in self.instances.iter().enumerate() {
                if inst["schemaId"] == *id {
                    self.spend()?;
                    let value = self.value(j, col)?;
                    index.entry(key(&value)?).or_default().push(j);
                }
            }
            self.indexes.insert(index_key.clone(), index);
        }
        Ok(self.indexes[&index_key]
            .get(&key(criterion)?)
            .cloned()
            .unwrap_or_default())
    }

    pub(super) fn lookup(
        &mut self,
        i: usize,
        f: &str,
        args: &[Expr],
        refs: &V,
    ) -> Result<Option<V>, String> {
        let (output, criteria) = if f == "XLOOKUP" {
            (&args[2], vec![(&args[1], &args[0])])
        } else {
            (
                &args[0],
                args[1..]
                    .as_chunks::<2>()
                    .0
                    .iter()
                    .map(|p| (&p[0], &p[1]))
                    .collect(),
            )
        };
        let Some(result) = reference(output, refs).filter(|r| r["table"].is_string()) else {
            return Ok(None);
        };
        let id = &result["table"];
        let horizontal = result["row"].is_string();
        let mut matches: Option<Vec<usize>> = None;
        for (field, criterion) in criteria {
            let field = reference(field, refs).ok_or("Choose a search row or column")?;
            if field["table"] != *id
                || horizontal != field["row"].is_string()
                || field["column"].is_string() == horizontal
            {
                return Err("Use rows or columns from the same table".into());
            }
            if !horizontal {
                let value = self.expr(i, criterion, refs)?;
                let found = self.matching(field, &value)?;
                if let Some(existing) = matches.as_mut() {
                    existing.retain(|j| found.binary_search(j).is_ok());
                } else {
                    matches = Some(found)
                }
            }
        }
        let Some(rows) = matches else { return Ok(None) };
        let col = self.column(id, &result["column"])?;
        match rows.as_slice() {
            [] => Err("#N/A · No match".into()),
            [j] => self.value(*j, col).map(Some),
            _ => Err("#MULTIPLE! · More than one match".into()),
        }
    }

    pub(super) fn range_values(&mut self, i: usize, r: &V) -> ResultV {
        let index = if r["schema"].is_string() {
            let mut choices = self
                .instances
                .iter()
                .enumerate()
                .filter(|(_, v)| v["schemaId"] == r["schema"]);
            let (j, _) = choices.next().ok_or("Missing instance")?;
            if choices.next().is_some() {
                return Err("Choose one instance for a range".into());
            }
            j
        } else {
            i
        };
        let schema = self.schema(index).ok_or("Missing schema")?;
        let area = if r["range"].is_string() {
            list(&schema["ranges"])
                .iter()
                .find(|a| a["id"] == r["range"])
                .ok_or("#REF! Missing range")?
        } else {
            &r["area"]
        };
        let x = area["x"].as_u64().unwrap_or(0);
        let y = area["y"].as_u64().unwrap_or(0);
        let w = area["w"].as_u64().unwrap_or(0);
        let h = area["h"].as_u64().unwrap_or(0);
        if w == 0 || h == 0 || w > 256 || h > 5000 || x > 255 || y > 4999 || w * h > 8000 {
            return Err("#REF! Invalid range".into());
        }
        self.budget = self
            .budget
            .checked_sub((w * h) as usize)
            .ok_or("Calculation limit reached")?;
        let mut items = vec![V::Null; (w * h) as usize];
        for c in list(&schema["cells"]) {
            let cx = c["x"].as_u64().unwrap_or(0);
            let cy = c["y"].as_u64().unwrap_or(0);
            if cx >= x && cx < x + w && cy >= y && cy < y + h && c["id"].is_string() {
                items[((cy - y) * w + cx - x) as usize] = self.value(index, c)?;
            }
        }
        Ok(V::Array(items))
    }
}
