use super::*;
use serde_json::json;

fn draft(id: &str, surcharge: &str, interest: &str) -> Value {
    json!({"id":id,"taxpayerId":"1234567890000","formCode":"1601EQ","status":"Draft","finalFlag":"0","returnPeriod":"2025Q1","values":{"frm1601EQ:txtSurcharge":surcharge,"frm1601EQ:txtInterest":interest}})
}

#[test]
fn keeps_separate_inputs_and_disputes_only_the_same_changed_field() {
    let mut g = Graph::default();
    let base = g
        .put(
            Node::edit("draft:x", vec![], draft("x", "0", "0")),
            "Original",
        )
        .unwrap();
    let a = g
        .put(
            Node::edit("draft:x", vec![base.clone()], draft("x", "100", "0")),
            "A",
        )
        .unwrap();
    let b = g
        .put(
            Node::edit("draft:x", vec![base], draft("x", "0", "50")),
            "B",
        )
        .unwrap();
    let plan = g.plan().unwrap();
    assert!(plan.reviews.is_empty());
    assert_eq!(
        plan.jobs.values().next().unwrap().value,
        draft("x", "100", "50")
    );
    g.put(Node::edit("draft:x", vec![b], draft("x", "123", "50")), "B")
        .unwrap();
    let plan = g.plan().unwrap();
    let conflict = plan.reviews.values().next().unwrap();
    assert_eq!(conflict.fields.len(), 1);
    assert_eq!(conflict.fields[0].path, "frm1601EQ:txtSurcharge");
    let side = if conflict.heads[0] == a {
        "left"
    } else {
        "right"
    };
    let result = g
        .choose(
            conflict,
            &json!({"$action":"merge","frm1601EQ:txtSurcharge":side}),
        )
        .unwrap();
    assert_eq!(result[0].value, draft("x", "100", "50"));
}

#[test]
fn offline_choices_have_stable_identity_and_opposites_reopen() {
    let mut g = Graph::default();
    let original = g
        .put(Node::edit("draft:x", vec![], draft("x", "0", "0")), "A")
        .unwrap();
    g.put(
        Node::edit("draft:x", vec![original.clone()], Value::Null),
        "A",
    )
    .unwrap();
    g.put(
        Node::edit("draft:x", vec![original], draft("x", "100", "0")),
        "B",
    )
    .unwrap();
    let plan = g.plan().unwrap();
    let review = plan.reviews.values().next().unwrap();
    assert_eq!(review.kind, "delete");
    let keep = g
        .choose(review, &json!({"$action":"keep"}))
        .unwrap()
        .remove(0);
    let delete = g
        .choose(review, &json!({"$action":"delete"}))
        .unwrap()
        .remove(0);
    let first = g.put(keep.clone(), "A").unwrap();
    assert_eq!(first, g.put(keep, "B").unwrap());
    assert!(g.plan().unwrap().reviews.is_empty());
    g.put(delete, "B").unwrap();
    let plan = g.plan().unwrap();
    assert_eq!(plan.reviews.len(), 1);
    let review = plan.reviews.values().next().unwrap();
    let again = g
        .choose(review, &json!({"$action":"keep"}))
        .unwrap()
        .remove(0);
    g.put(again, "A").unwrap();
    assert!(g.plan().unwrap().reviews.is_empty());
}

#[test]
fn separate_ids_stay_separate_until_a_decision() {
    let mut g = Graph::default();
    for id in ["a", "b"] {
        g.put(
            Node::edit(&format!("draft:{id}"), vec![], draft(id, "25", "0")),
            id,
        )
        .unwrap();
    }
    let plan = g.plan().unwrap();
    let review = plan.reviews.values().next().unwrap();
    assert_eq!(review.kind, "match");
    let both = g
        .choose(review, &json!({"$action":"both"}))
        .unwrap()
        .remove(0);
    let merge = g
        .choose(review, &json!({"$action":"merge"}))
        .unwrap()
        .remove(0);
    g.put(both, "A").unwrap();
    assert!(g.plan().unwrap().reviews.is_empty());
    g.put(merge, "B").unwrap();
    assert_eq!(
        g.plan().unwrap().reviews.values().next().unwrap().kind,
        "decision"
    );
}

#[test]
fn money_formatting_is_not_a_dispute_and_blank_is_not_zero() {
    let mut g = Graph::default();
    let id = g
        .put(
            Node::edit("draft:x", vec![], draft("x", "0.00", "0")),
            "base",
        )
        .unwrap();
    g.put(
        Node::edit("draft:x", vec![id.clone()], draft("x", "1,000.00", "0")),
        "A",
    )
    .unwrap();
    g.put(
        Node::edit("draft:x", vec![id], draft("x", "1000", "4")),
        "B",
    )
    .unwrap();
    let plan = g.plan().unwrap();
    assert!(plan.reviews.is_empty());
    assert_eq!(
        plan.jobs.values().next().unwrap().value["values"]["frm1601EQ:txtInterest"],
        "4"
    );
    let (_, fields) = compare(&draft("x", "", "0"), &draft("x", "0", "0"), None);
    assert_eq!(fields.len(), 1);
    let (_, fields) = compare(&draft("x", "1,00", "0"), &draft("x", "100", "0"), None);
    assert_eq!(fields.len(), 1);
}

fn same_value_branches(graph: &mut Graph, count: usize) -> Vec<String> {
    (1..=count)
        .map(|i| {
            let initial = Node::edit("draft:a", vec![], draft("a", &i.to_string(), "0"));
            let parent = graph.put(initial, "Original").unwrap();
            graph
                .put(
                    Node::edit("draft:a", vec![parent], draft("a", "0", "0")),
                    "Edited",
                )
                .unwrap()
        })
        .collect()
}

#[test]
fn legacy_join_keeps_a_projected_pair_and_its_first_edit() {
    let mut g = Graph::default();
    let ids = same_value_branches(&mut g, 3);
    let mut old = ids[0].clone();
    for id in &ids[1..] {
        let mut join = Node::edit("draft:a", vec![old, id.clone()], draft("a", "0", "0"));
        join.op = "join".into();
        old = g.put(join, "Both devices").unwrap();
    }
    let other = g
        .put(
            Node::edit("draft:b", vec![], draft("b", "0", "0")),
            "Second",
        )
        .unwrap();
    let keys = vec!["draft:a".to_string(), "draft:b".to_string()];
    let projected = draft("a", "10", "0");
    let decision = Node {
        key: pair_key(&keys),
        parents: vec![],
        op: "merge".into(),
        value: json!({"keys":keys, "sources":[old, other], "merged":projected}),
    };
    g.put(decision, "Existing decision").unwrap();
    // An offline, read-only load must honor the old join without publishing anything.
    assert!(g.fold_joins(false).is_empty());
    assert_eq!(g.heads["draft:a"].len(), 1);
    // Receiving the canonical form from another peer must not undo the merge.
    let mut canonical = Node::edit("draft:a", ids, draft("a", "0", "0"));
    canonical.op = "join".into();
    let canonical = g.put(canonical, "Other peer").unwrap();
    assert!(g.fold_joins(true).is_empty());
    assert_eq!(g.heads["draft:a"], Set::from([canonical]));
    let plan = g.plan().unwrap();
    assert!(plan.reviews.is_empty());
    assert!(plan.targets["draft:b"].1.is_null());
    assert_eq!(plan.targets["draft:a"], (old.clone(), projected));
    let base = plan.merge_bases["draft:a"].clone();
    assert_eq!(base.parents, [old]);
    let parent = g.put(base, "Merged drafts").unwrap();
    g.put(
        Node::edit("draft:a", vec![parent], draft("a", "20", "0")),
        "New edit",
    )
    .unwrap();
    assert!(g.plan().unwrap().targets["draft:b"].1.is_null());
}

#[test]
fn many_equal_branches_use_bounded_joins_and_preserve_unseen_concurrent_edits() {
    let mut g = Graph::default();
    let ids = same_value_branches(&mut g, 35);
    let created = g.fold_joins(true);
    assert!(created
        .iter()
        .all(|join| (2..=16).contains(&join.parents.len())));
    assert_eq!(g.heads["draft:a"].len(), 1);
    let joined = g.heads["draft:a"].first().unwrap().clone();
    assert!(ids.iter().all(|id| g.ancestors(&joined).contains(id)));
    assert!(g.fold_joins(true).is_empty());
    // A disconnected author edited just one branch, not the entire group.
    g.put(
        Node::edit("draft:a", vec![ids[0].clone()], draft("a", "7", "0")),
        "Offline",
    )
    .unwrap();
    g.fold_joins(true);
    assert_eq!(g.heads["draft:a"].len(), 2);
    assert_eq!(g.plan().unwrap().reviews.len(), 1);
}
