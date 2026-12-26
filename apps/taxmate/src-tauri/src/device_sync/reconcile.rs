//! Content-addressed revision DAG. Identical actions on identical parents have
//! one identity, including when made independently on disconnected devices.
use super::{filing, records};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeMap as Map, BTreeSet as Set};
const MAX_PARENTS: usize = 16;
pub(super) const JOIN_LABEL: &str = "Combined changes";
pub(super) const INVALID: &str = "Invalid or incompatible sync revision.";
pub(super) const STALE: &str = "The saved records changed. Review the latest copies.";
pub(super) fn hash(value: &Value) -> String {
    let mut canonical = value.clone();
    canonical.sort_all_objects();
    hex::encode(Sha256::digest(canonical.to_string().as_bytes()))
}

#[derive(Clone, Serialize, Deserialize, Debug)]
#[serde(deny_unknown_fields)]
pub(super) struct Node {
    pub key: String,
    pub parents: Vec<String>,
    pub value: Value,
    pub op: String,
}
impl Node {
    pub fn edit(key: &str, mut parents: Vec<String>, value: Value) -> Self {
        parents.sort();
        Self {
            key: key.into(),
            parents,
            value,
            op: "save".into(),
        }
    }
    pub fn id(&self) -> String {
        hash(&json!(["taxmate-v2", self]))
    }
    pub fn projected_value(&self) -> &Value {
        if self.key.starts_with("pair:") {
            &self.value["merged"]
        } else {
            &self.value
        }
    }
    pub fn projection(&self) -> bool {
        self.op == "merge" && self.projected_value()["formCode"] == "1601EQ"
    }
    pub fn project(&mut self, values: &Value) -> Result<(), String> {
        if !self.projection() {
            return Err(INVALID.into());
        }
        let old = &self.projected_value()["values"];
        let changed = names(old, values);
        for field in changed {
            if !derived(&field) && field != "txtEmail" && old.get(&field) != values.get(&field) {
                return Err(INVALID.into());
            }
        }
        if self.key.starts_with("pair:") {
            self.value["merged"]["values"] = values.clone()
        } else {
            self.value["values"] = values.clone()
        }
        Ok(())
    }
}

#[derive(Default)]
pub(super) struct Graph {
    pub nodes: Map<String, Node>,
    pub heads: Map<String, Set<String>>,
    pub labels: Map<String, String>,
    // Only lossless, equal-value joins are transparent. Choices, edits and
    // merges are real revisions, even if they happen to have the same value.
    joins: Set<String>,
}
#[derive(Default)]
pub(super) struct Plan {
    pub targets: Map<String, (String, Value)>,
    pub reviews: Map<String, Review>,
    pub jobs: Map<String, Node>,
    pub absorbed: Map<String, String>,
    pub merge_bases: Map<String, Node>,
}
#[derive(Serialize, Deserialize, Clone)]
pub(super) struct Field {
    pub path: String,
    pub base: Option<Value>,
    pub left: Value,
    pub right: Value,
    #[serde(default)]
    members: Vec<String>,
}
#[derive(Serialize, Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub(super) struct Review {
    pub id: String,
    pub keys: Vec<String>,
    pub title: String,
    pub kind: String,
    pub left: String,
    pub right: String,
    pub fields: Vec<Field>,
    #[serde(default)]
    pub attempts: Vec<filing::Attempt>,
    pub can_merge: bool,
    pub can_split: bool,
    #[serde(skip)]
    pub heads: Vec<String>,
    #[serde(rename = "preview", default)]
    pub proposal: Value,
    #[serde(skip)]
    pair_parents: Vec<String>,
}
impl Review {
    pub fn dependency(key: &str, title: String, value: Value) -> Self {
        let mut review = Self::hold(key, title, value);
        review.kind = "dependency".into();
        review.fields.clear();
        review
    }
    pub fn hold(key: &str, title: String, value: Value) -> Self {
        Self {
            id: hash(&json!([key, title, value])),
            keys: vec![key.into()],
            title,
            kind: "filing".into(),
            left: "Saved record".into(),
            right: "Filing status".into(),
            attempts: vec![],
            fields: vec![Field {
                path: "Status".into(),
                base: None,
                left: value,
                right: json!("Review filing history before sending"),
                members: vec![],
            }],
            can_merge: false,
            can_split: false,
            heads: vec![],
            proposal: Value::Null,
            pair_parents: vec![],
        }
    }
}

fn names(left: &Value, right: &Value) -> Set<String> {
    [left, right]
        .into_iter()
        .filter_map(Value::as_object)
        .flat_map(|m| m.keys().cloned())
        .collect()
}
fn derived(field: &str) -> bool {
    let Some(name) = field.strip_prefix("frm1601EQ:") else {
        return false;
    };
    matches!(
        name,
        "txtTotalTaxesWithheld"
            | "txtTotalRemittances"
            | "txtTaxStillDue"
            | "txtTotalPenalties"
            | "txtTotalAmountDue"
    ) || (13..=18)
        .any(|row| name == format!("txtTaxRate{row}") || name == format!("txtTaxWithheld{row}"))
}
fn set_field(target: &mut Value, key: &str, value: Option<&Value>) {
    if let Some(v) = value {
        target[key] = v.clone()
    } else if let Some(m) = target.as_object_mut() {
        m.remove(key);
    }
}
fn display(row: &Value) -> Value {
    if row.is_null() {
        return Value::Null;
    }
    row.get("values").unwrap_or(row).clone()
}
fn title(row: &Value) -> String {
    let text = |k: &str| row[k].as_str().unwrap_or("");
    if row.get("taxpayerId").is_some() {
        let designation = if row["values"]["frm1601EQ:optAmendedReturn"] == "Y" {
            "Amended"
        } else {
            "Draft"
        };
        format!(
            "{} · {} · {} · {designation}",
            text("taxpayerId"),
            text("formCode"),
            text("returnPeriod")
        )
    } else {
        format!("{} · {}", text("taxpayerName"), text("id"))
    }
}
fn compatible(left: &Value, right: &Value) -> bool {
    left["formCode"] == "1601EQ"
        && left["status"] == "Draft"
        && right["status"] == "Draft"
        && [
            "formCode",
            "taxpayerId",
            "returnPeriod",
            "carryForward",
            "qapSource",
        ]
        .iter()
        .all(|k| left.get(*k) == right.get(*k))
        && left["values"]["frm1601EQ:optAmendedReturn"]
            == right["values"]["frm1601EQ:optAmendedReturn"]
}
// Compare complete decimal inputs exactly, without rounding or treating
// incomplete drafts, malformed grouping, deliberate clears or IDs as money.
fn decimal(field: &str, value: &Value) -> Option<String> {
    let name = field.strip_prefix("frm1601EQ:txt")?;
    if !matches!(
        name,
        "Surcharge"
            | "Interest"
            | "Compromise"
            | "RemittanceFirstMonth"
            | "RemittanceSecondMonth"
            | "TaxRemittedPreviousReturn"
            | "OverremittancePreviousQuarter"
            | "TaxBase13"
            | "TaxBase14"
            | "TaxBase15"
            | "TaxBase16"
            | "TaxBase17"
            | "TaxBase18"
    ) {
        return None;
    }
    let value = value.as_str()?.trim();
    let text = value.strip_prefix('₱').unwrap_or(value).trim_start();
    let (whole, fraction) = match text.split_once('.') {
        Some((_, "")) => return None,
        Some(parts) => parts,
        None => (text, ""),
    };
    if !fraction.bytes().all(|c| c.is_ascii_digit()) {
        return None;
    }
    let grouped = whole.contains(',');
    for (i, part) in whole.split(',').enumerate() {
        if part.is_empty()
            || !part.bytes().all(|c| c.is_ascii_digit())
            || (grouped
                && if i == 0 {
                    part.len() > 3
                } else {
                    part.len() != 3
                })
        {
            return None;
        }
    }
    let whole = whole.replace(',', "");
    Some(format!(
        "{}.{}",
        whole.trim_start_matches('0'),
        fraction.trim_end_matches('0')
    ))
}
fn equivalent(field: &str, x: &Value, y: &Value) -> bool {
    x == y || decimal(field, x).is_some_and(|a| Some(a) == decimal(field, y))
}
fn compare(left: &Value, right: &Value, base: Option<&Value>) -> (Value, Vec<Field>) {
    let mut result = left.clone();
    let (a, b) = (&left["values"], &right["values"]);
    let shared = base.map(|v| &v["values"]);
    let mut groups: Map<String, Vec<String>> = Map::new();
    let fields = names(a, b);
    let control_changes = |name: &str| a.get(name) != b.get(name);
    let linked = ["optTaxesWithheld", "optCategory", "txtYear"]
        .iter()
        .any(|k| control_changes(&format!("frm1601EQ:{k}")));
    for field in fields {
        if derived(&field) {
            continue;
        }
        let mut group = field.clone();
        let row = field
            .strip_prefix("frm1601EQ:txtATC")
            .or_else(|| field.strip_prefix("frm1601EQ:txtTaxBase"));
        if linked
            && (row.is_some()
                || matches!(
                    field.as_str(),
                    "frm1601EQ:optTaxesWithheld" | "frm1601EQ:optCategory" | "frm1601EQ:txtYear"
                ))
        {
            group = "Withholding options and ATC rows".into();
        } else if let Some(index) = row {
            if control_changes(&format!("frm1601EQ:txtATC{index}")) {
                group = format!("ATC row {index}")
            }
        }
        groups.entry(group).or_default().push(field);
    }
    let mut disputes = vec![];
    for (path, keys) in groups {
        let select = |v: &Value| {
            if keys.len() == 1 {
                v.get(&keys[0]).cloned().unwrap_or(Value::Null)
            } else {
                Value::Object(
                    keys.iter()
                        .filter_map(|k| v.get(k).map(|val| (k.clone(), val.clone())))
                        .collect(),
                )
            }
        };
        let (x, y, z) = (select(a), select(b), shared.map(select));
        let equal = |x: &Value, y: &Value| {
            if keys.len() == 1 {
                equivalent(&keys[0], x, y)
            } else {
                keys.iter().all(|k| equivalent(k, &x[k], &y[k]))
            }
        };
        if equal(&x, &y) || z.as_ref().is_some_and(|v| equal(v, &y)) {
            continue;
        }
        if z.as_ref().is_some_and(|v| equal(v, &x)) {
            for key in &keys {
                set_field(&mut result["values"], key, b.get(key));
            }
        } else {
            disputes.push(Field {
                path,
                base: z,
                left: x,
                right: y,
                members: keys,
            });
        }
    }
    (result, disputes)
}

pub(super) fn pair_key(keys: &[String]) -> String {
    format!("pair:{}", hash(&json!(keys)))
}
fn same_identity(a: &Value, b: &Value) -> bool {
    a["taxpayerId"] == b["taxpayerId"] && a["formCode"] == b["formCode"]
}
impl Graph {
    pub fn put(&mut self, node: Node, label: &str) -> Result<String, String> {
        let id = node.id();
        if self.nodes.contains_key(&id) {
            return Ok(id);
        }
        if node.parents.len() > MAX_PARENTS
            || node.parents.windows(2).any(|p| p[0] >= p[1])
            || node
                .parents
                .iter()
                .any(|p| self.nodes.get(p).is_none_or(|n| n.key != node.key))
            || !matches!(
                node.op.as_str(),
                "save" | "merge" | "choice" | "join" | "restore" | "materialize"
            )
        {
            return Err(INVALID.into());
        }
        if node.key.starts_with("pair:") {
            let keys: Vec<String> =
                serde_json::from_value(node.value["keys"].clone()).map_err(|_| INVALID)?;
            let sources: Vec<String> =
                serde_json::from_value(node.value["sources"].clone()).map_err(|_| INVALID)?;
            if keys.len() != 2
                || keys[0] >= keys[1]
                || sources.len() != 2
                || pair_key(&keys) != node.key
                || keys.iter().zip(&sources).any(|(key, id)| {
                    !key.starts_with("draft:")
                        || self
                            .nodes
                            .get(id)
                            .is_none_or(|n| n.key != *key || n.value.is_null())
                })
            {
                return Err(INVALID.into());
            }
            let a = &self.nodes[&sources[0]].value;
            let b = &self.nodes[&sources[1]].value;
            if !same_identity(a, b) || a["returnPeriod"] != b["returnPeriod"] {
                return Err(INVALID.into());
            }
            if !node.value["merged"].is_null() {
                let merged = &node.value["merged"];
                if !compatible(a, b) || !compatible(a, merged) {
                    return Err(INVALID.into());
                }
                records::validate(&keys[0], merged)?;
            }
            if node.value != json!({"keys":keys,"sources":sources,"merged":node.value["merged"]}) {
                return Err(INVALID.into());
            }
        } else if node.key.starts_with("evidence:") {
            if !node.parents.is_empty() {
                return Err(INVALID.into());
            }
            super::evidence::validate(&node.key, &node.value)?;
        } else if node.key.starts_with("event:") {
            if !node.parents.is_empty() {
                return Err(INVALID.into());
            }
            filing::validate(&node.key, &node.value)?;
        } else if node.value.is_null() {
            if node.parents.is_empty() {
                return Err(INVALID.into());
            }
        } else {
            if node.key.starts_with("suite:") {
                super::suite::validate(&node.key, &node.value)?;
            } else {
                records::validate(&node.key, &node.value)?;
            }
            if node.key.starts_with("draft:")
                && node.parents.iter().any(|id| {
                    let previous = &self.nodes[id].value;
                    !previous.is_null() && !same_identity(previous, &node.value)
                })
            {
                return Err(INVALID.into());
            }
        }
        self.insert(id.clone(), node, label.to_owned());
        Ok(id)
    }
    pub fn insert(&mut self, id: String, node: Node, label: String) {
        let join = node.op == "join"
            && !node.key.starts_with("pair:")
            && node.parents.len() >= 2
            && node.parents.iter().all(|parent| {
                let input = &self.nodes[parent];
                input.key == node.key && input.value == node.value
            });
        // Re-open groups folded by load() when a batch adds another edit
        // or an equivalent join. Only genuine edits consume the inputs.
        if let Some(heads) = self.heads.get_mut(&node.key) {
            if heads.iter().any(|head| self.joins.contains(head)) {
                *heads = Self::inputs(&self.nodes, &self.joins, std::mem::take(heads));
            }
        }
        if join {
            // Retain the original ID for wire compatibility and descendants.
            // Arrival order must never determine which histories get joined.
            self.joins.insert(id.clone());
        } else {
            let heads = self.heads.entry(node.key.clone()).or_default();
            for parent in &node.parents {
                if self.joins.contains(parent) {
                    for input in Self::inputs(&self.nodes, &self.joins, [parent.clone()]) {
                        heads.remove(&input);
                    }
                } else {
                    heads.remove(parent);
                }
            }
            heads.insert(id.clone());
        }
        self.labels.insert(id.clone(), label);
        self.nodes.insert(id, node);
    }

    // Old journals can contain very deep, overlapping trees of joins.
    // Traverse each join once without recursing or touching genuine edits.
    fn inputs(
        nodes: &Map<String, Node>,
        joins: &Set<String>,
        ids: impl IntoIterator<Item = String>,
    ) -> Set<String> {
        let mut pending: Vec<_> = ids.into_iter().collect();
        let mut seen = Set::new();
        let mut inputs = Set::new();
        while let Some(id) = pending.pop() {
            if !joins.contains(&id) {
                inputs.insert(id);
            } else if seen.insert(id.clone()) {
                pending.extend(nodes[&id].parents.iter().cloned());
            }
        }
        inputs
    }

    fn same_source(&self, left: &str, right: &str) -> bool {
        left == right
            || (self.joins.contains(left)
                && self.joins.contains(right)
                && Self::inputs(&self.nodes, &self.joins, [left.to_owned()])
                    == Self::inputs(&self.nodes, &self.joins, [right.to_owned()]))
    }

    // Before upgrading, a database may have joined the same edits in another
    // order. Reuse only a join that covers exactly the current inputs, so
    // offline reads honor old decisions without inventing unpersisted IDs.
    fn existing_joins(&self) -> Map<Set<String>, String> {
        let mut tips = self.joins.clone();
        for id in &self.joins {
            for parent in &self.nodes[id].parents {
                tips.remove(parent);
            }
        }
        tips.into_iter()
            .map(|id| {
                let inputs = Self::inputs(&self.nodes, &self.joins, [id.clone()]);
                (inputs, id)
            })
            .collect()
    }

    // Build the same bounded tree from sorted underlying edits on every
    // device. Only a rebuild can publish missing nodes, in parent-first order.
    pub fn fold_joins(&mut self, publish: bool) -> Vec<Node> {
        let mut created = vec![];
        let mut legacy = None;
        let keys: Vec<_> = self
            .heads
            .iter()
            .filter(|(key, heads)| {
                heads.len() > 1
                    && !key.starts_with("pair:")
                    && !key.starts_with("event:")
                    && !key.starts_with("evidence:")
            })
            .map(|(key, _)| key.clone())
            .collect();
        for key in keys {
            let heads = self.heads.remove(&key).unwrap();
            let mut groups: Map<String, Set<String>> = Map::new();
            for id in Self::inputs(&self.nodes, &self.joins, heads) {
                groups
                    .entry(hash(&self.nodes[&id].value))
                    .or_default()
                    .insert(id);
            }
            let mut folded = Set::new();
            for group in groups.into_values() {
                if let Some(id) = self.fold_group(&key, &group, publish, &mut created) {
                    folded.insert(id);
                } else if let Some(id) = legacy
                    .get_or_insert_with(|| self.existing_joins())
                    .get(&group)
                {
                    folded.insert(id.clone());
                } else {
                    folded.extend(group);
                }
            }
            self.heads.insert(key, folded);
        }
        created
    }

    fn fold_group(
        &mut self,
        key: &str,
        group: &Set<String>,
        publish: bool,
        created: &mut Vec<Node>,
    ) -> Option<String> {
        let mut level: Vec<_> = group.iter().cloned().collect();
        while level.len() > 1 {
            let mut next = Vec::new();
            for chunk in level.chunks(MAX_PARENTS) {
                if chunk.len() == 1 {
                    next.push(chunk[0].clone());
                    continue;
                }
                let mut join = Node::edit(key, chunk.to_vec(), self.nodes[&chunk[0]].value.clone());
                join.op = "join".into();
                let id = join.id();
                if !self.nodes.contains_key(&id) {
                    if !publish {
                        return None;
                    }
                    self.insert(id.clone(), join.clone(), JOIN_LABEL.into());
                    created.push(join);
                }
                next.push(id);
            }
            level = next;
        }
        level.pop()
    }

    pub fn ancestors(&self, start: &str) -> Set<String> {
        let mut pending = vec![start.to_string()];
        let mut all = Set::new();
        while let Some(id) = pending.pop() {
            if all.insert(id.clone()) {
                pending.extend(self.nodes[&id].parents.iter().cloned())
            }
        }
        all
    }
    fn common(&self, a: &str, b: &str) -> Option<&Value> {
        let left = self.ancestors(a);
        let right = self.ancestors(b);
        let common = left.intersection(&right).collect::<Set<_>>();
        let mut maximal = common.clone();
        for id in common {
            for p in &self.nodes[id].parents {
                maximal.remove(p);
            }
        }
        if maximal.len() != 1 {
            return None;
        }
        let value = &self.nodes[*maximal.first()?].value;
        (!value.is_null()).then_some(value)
    }

    fn review(&self, keys: Vec<String>, heads: Vec<String>, pair_parents: Vec<String>) -> Review {
        let (a, b) = (&heads[0], &heads[1]);
        let (left, right) = (&self.nodes[a].value, &self.nodes[b].value);
        let pair = keys.len() == 2;
        let profile = keys[0].starts_with("profile:");
        let deleted = left.is_null() || right.is_null();
        let kind = if pair {
            if pair_parents.is_empty() {
                "match"
            } else {
                "decision"
            }
        } else if deleted {
            "delete"
        } else if profile {
            "profile"
        } else {
            "fields"
        };
        let base = if pair { None } else { self.common(a, b) };
        let can_merge = !deleted
            && !profile
            && compatible(left, right)
            && base.is_none_or(|v| compatible(v, left));
        let (proposal, fields) = if can_merge {
            compare(left, right, base)
        } else {
            let l = display(left);
            let r = display(right);
            let fields = names(&l, &r)
                .into_iter()
                .filter(|k| l.get(k) != r.get(k))
                .map(|k| Field {
                    path: k.clone(),
                    base: base.and_then(|v| display(v).get(&k).cloned()),
                    left: l[&k].clone(),
                    right: r[&k].clone(),
                    members: vec![],
                })
                .collect();
            (Value::Null, fields)
        };
        let label = |id: &str, suffix: &str| {
            let label = &self.labels[id];
            if self.labels[a] == self.labels[b] {
                format!("{label} · {suffix}")
            } else {
                label.clone()
            }
        };
        Review {
            id: hash(&json!([keys, heads, pair_parents])),
            title: if let Some(title) = super::suite::title(&keys[0]) {
                title
            } else if let Some(id) = keys[0].strip_prefix("checklist:") {
                format!("Filing checklist · {id}")
            } else if keys[0].starts_with("archive:") {
                keys[0].replace(':', " · ")
            } else {
                title(if left.is_null() { right } else { left })
            },
            kind: kind.into(),
            left: label(a, "1"),
            right: label(b, "2"),
            fields,
            attempts: vec![],
            can_merge,
            can_split: pair
                || (keys[0].starts_with("draft:") && !deleted && !profile && base.is_none()),
            keys,
            heads,
            proposal,
            pair_parents,
        }
    }

    pub fn plan(&self) -> Result<Plan, String> {
        let mut plan = Plan::default();
        let mut matches: Map<String, Vec<String>> = Map::new();
        for (key, heads) in &self.heads {
            if key.starts_with("event:") || key.starts_with("evidence:") || key.starts_with("pair:")
            {
                continue;
            }
            let first = heads.first().ok_or(INVALID)?;
            let value = &self.nodes[first].value;
            if heads.len() == 1 {
                plan.targets
                    .insert(key.clone(), (first.clone(), value.clone()));
                if key.starts_with("draft:") && value["status"] == "Draft" {
                    let group = hash(&json!([
                        value["taxpayerId"],
                        value["formCode"],
                        value["returnPeriod"]
                    ]));
                    matches.entry(group).or_default().push(key.clone());
                }
                continue;
            }
            let parents: Vec<_> = heads.iter().take(2).cloned().collect();
            let other = &self.nodes[&parents[1]].value;
            if value["status"] == "Final" || other["status"] == "Final" {
                let hold = Review::hold(
                    key,
                    "Concurrent change to an unfiled final return".into(),
                    json!([value, other]),
                );
                plan.reviews.insert(hold.id.clone(), hold);
                continue;
            }
            let review = self.review(vec![key.clone()], parents, vec![]);
            if review.can_merge && review.fields.is_empty() {
                let mut job = Node::edit(key, review.heads.clone(), review.proposal.clone());
                job.op = "merge".into();
                plan.jobs.insert(review.id.clone(), job);
            } else {
                plan.reviews.insert(review.id.clone(), review);
            }
        }
        // Resolve recorded aliases independently of today's candidate groups.
        // Deleting, finalizing, or moving the surviving draft to another period
        // must never bring back its unchanged source. A late edit is a new head.
        let mut merging = Vec::new();
        let mut uses = Map::<String, usize>::new();
        for (key, heads) in &self.heads {
            if !key.starts_with("pair:") || heads.len() != 1 {
                continue;
            }
            let d = &self.nodes[heads.first().ok_or(INVALID)?].value;
            if d["merged"].is_null() {
                continue;
            }
            let a = d["keys"][0].as_str().ok_or(INVALID)?;
            let b = d["keys"][1].as_str().ok_or(INVALID)?;
            let other = d["sources"][1].as_str().ok_or(INVALID)?;
            if plan
                .targets
                .get(b)
                .is_none_or(|(id, _)| !self.same_source(id, other))
            {
                continue;
            }
            *uses.entry(a.to_owned()).or_default() += 1;
            *uses.entry(b.to_owned()).or_default() += 1;
            merging.push((a, b, d));
        }
        for (a, b, d) in merging {
            if uses[a] > 1 || uses[b] > 1 {
                continue;
            }
            let Some((id, value)) = plan.targets.get_mut(a) else {
                continue;
            };
            let source = d["sources"][0].as_str().ok_or(INVALID)?;
            // An edit made before seeing the decision is concurrent with it.
            // Only hide the other copy if this edit descended from the merged inputs.
            let mut base = Node::edit(a, vec![source.into()], d["merged"].clone());
            base.op = "materialize".into();
            if self.same_source(id, source) {
                // Keep the original materialization ID for the next local edit.
                *id = source.to_owned();
                *value = base.value.clone();
                plan.merge_bases.insert(a.to_owned(), base);
            } else if !self.ancestors(id).contains(&base.id()) {
                continue;
            }
            plan.absorbed.insert(b.into(), a.into());
            plan.targets.get_mut(b).ok_or(INVALID)?.1 = Value::Null;
        }
        for group in matches.values() {
            for (i, a) in group.iter().enumerate() {
                for b in group.iter().skip(i + 1) {
                    if plan.targets[a].1.is_null() || plan.targets[b].1.is_null() {
                        continue;
                    }
                    let keys = vec![a.clone(), b.clone()];
                    let pair = pair_key(&keys);
                    let parents: Vec<String> = self
                        .heads
                        .get(&pair)
                        .into_iter()
                        .flatten()
                        .cloned()
                        .collect();
                    let sources = vec![plan.targets[a].0.clone(), plan.targets[b].0.clone()];
                    if parents.len() == 1 && self.nodes[&parents[0]].value["merged"].is_null() {
                        continue;
                    }
                    let review = self.review(keys, sources, parents);
                    plan.reviews.insert(review.id.clone(), review);
                }
            }
        }
        Ok(plan)
    }

    // A pending manual merge records left/right choices in the original
    // source order. Reconstruct that review only for exactly equivalent inputs.
    pub fn original_review(&self, current: &Review, id: &str, job: &Node) -> Option<Review> {
        if !current.can_merge || !job.projection() {
            return None;
        }
        let sources: Vec<String> = if current.keys.len() == 2 {
            serde_json::from_value(job.value["sources"].clone()).ok()?
        } else {
            job.parents.clone()
        };
        if sources.len() != 2
            || !current
                .heads
                .iter()
                .all(|head| sources.iter().any(|source| self.same_source(head, source)))
            || hash(&json!([current.keys, sources, current.pair_parents])) != id
        {
            return None;
        }
        Some(self.review(current.keys.clone(), sources, current.pair_parents.clone()))
    }

    pub fn choose(&self, r: &Review, choices: &Value) -> Result<Vec<Node>, String> {
        let action = choices["$action"].as_str().ok_or(INVALID)?;
        let (left, right) = (
            &self.nodes[&r.heads[0]].value,
            &self.nodes[&r.heads[1]].value,
        );
        let pair = r.keys.len() == 2;
        let mut selected = match action {
            "delete" if r.kind == "delete" => Value::Null,
            "keep" if r.kind == "delete" => {
                if left.is_null() {
                    right.clone()
                } else {
                    left.clone()
                }
            }
            "left" | "right" if !pair && !r.can_merge && r.kind != "delete" => {
                if action == "left" {
                    left.clone()
                } else {
                    right.clone()
                }
            }
            "both" if r.can_split => Value::Null,
            "merge" if r.can_merge => {
                let mut v = r.proposal.clone();
                for field in &r.fields {
                    let from = match choices[&field.path].as_str() {
                        Some("left") => left,
                        Some("right") => right,
                        _ => return Err("Choose a value for every disputed field.".into()),
                    };
                    for name in &field.members {
                        set_field(&mut v["values"], name, from["values"].get(name));
                    }
                }
                v
            }
            _ => return Err(INVALID.into()),
        };
        let op = if action == "merge" { "merge" } else { "choice" };
        if pair {
            return Ok(vec![Node {
                key: pair_key(&r.keys),
                parents: r.pair_parents.clone(),
                op: op.into(),
                value: json!({"keys":r.keys,"sources":r.heads,"merged":selected}),
            }]);
        }
        let mut nodes = vec![];
        if action == "both" {
            selected = left.clone();
            let h = hash(&json!(["split", r.id]));
            let id = format!(
                "{}-{}-5{}-8{}-{}",
                &h[..8],
                &h[8..12],
                &h[13..16],
                &h[17..20],
                &h[20..32]
            );
            let mut copy = right.clone();
            copy["id"] = json!(id);
            nodes.push(Node::edit(&format!("draft:{id}"), vec![], copy));
        }
        nodes.push(Node {
            key: r.keys[0].clone(),
            parents: r.heads.clone(),
            op: op.into(),
            value: selected,
        });
        if action == "both" {
            let mut keys = nodes.iter().map(|n| n.key.clone()).collect::<Vec<_>>();
            keys.sort();
            let sources: Vec<_> = keys
                .iter()
                .map(|k| nodes.iter().find(|n| n.key == *k).unwrap().id())
                .collect();
            nodes.push(Node {
                key: pair_key(&keys),
                parents: vec![],
                op: "choice".into(),
                value: json!({"keys":keys,"sources":sources,"merged":null}),
            });
        }
        Ok(nodes)
    }
}
#[cfg(test)]
#[path = "reconcile_tests.rs"]
mod tests;
