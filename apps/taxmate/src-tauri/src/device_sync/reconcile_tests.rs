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
