//! Messages of a chat held outside the app, handed over when a conversation is created so the user
//! can read the history there. Display only: the agent gets its context from its own resumed session.

use aionui_db::models::MessageRow;
use serde_json::{Value, json};

/// Request-only key of `extra`; it is removed before the conversation is stored.
const KEY: &str = "imported_history";
/// Newest messages kept.
const MAX_MESSAGES: usize = 2000;

#[derive(Debug, PartialEq)]
pub(crate) struct ImportedMessage {
    from_user: bool,
    content: String,
    created_at: i64,
}

/// Remove the history from `extra` and return its well-formed messages, oldest first.
pub(crate) fn take_imported_history(extra: &mut Value) -> Vec<ImportedMessage> {
    let Some(Value::Array(items)) = extra.as_object_mut().and_then(|object| object.remove(KEY)) else {
        return Vec::new();
    };
    let skipped = items.len().saturating_sub(MAX_MESSAGES);
    items.iter().skip(skipped).filter_map(parse).collect()
}

fn parse(item: &Value) -> Option<ImportedMessage> {
    let from_user = match item.get("role")?.as_str()? {
        "user" => true,
        "assistant" => false,
        _ => return None,
    };
    let content = item.get("content")?.as_str()?;
    let created_at = item.get("created_at")?.as_i64()?;
    (!content.is_empty()).then(|| ImportedMessage {
        from_user,
        content: content.to_owned(),
        created_at,
    })
}

impl ImportedMessage {
    /// The row the chat renders, like any finished text message.
    pub(crate) fn into_row(self, id: String, conversation_id: &str) -> MessageRow {
        MessageRow {
            id: id.clone(),
            conversation_id: conversation_id.to_owned(),
            msg_id: Some(id),
            r#type: "text".into(),
            content: json!({ "content": self.content }).to_string(),
            position: Some(if self.from_user { "right" } else { "left" }.into()),
            status: Some("finish".into()),
            hidden: false,
            created_at: self.created_at,
            backend_turn_id: None,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_the_history_out_of_extra() {
        let mut extra = json!({ "workspace": "/p", "imported_history": [
            { "role": "user", "content": "hi", "created_at": 1 },
        ]});

        assert_eq!(take_imported_history(&mut extra).len(), 1);
        assert_eq!(extra, json!({ "workspace": "/p" }));
    }

    #[test]
    fn drops_entries_that_are_not_messages() {
        let mut extra = json!({ "imported_history": [
            { "role": "system", "content": "x", "created_at": 1 },
            { "role": "user", "content": "", "created_at": 2 },
            { "role": "assistant", "content": "ok" },
            "text",
            { "role": "assistant", "content": "ok", "created_at": 3 },
        ]});

        let messages = take_imported_history(&mut extra);

        assert_eq!(messages.len(), 1);
        assert_eq!(
            messages
                .into_iter()
                .next()
                .unwrap()
                .into_row("m1".into(), "c1")
                .position
                .as_deref(),
            Some("left")
        );
    }

    #[test]
    fn keeps_only_the_newest_messages() {
        let items: Vec<Value> = (0..MAX_MESSAGES + 5)
            .map(|i| json!({ "role": "user", "content": "m", "created_at": i }))
            .collect();
        let mut extra = json!({ "imported_history": items });

        let messages = take_imported_history(&mut extra);

        assert_eq!(messages.len(), MAX_MESSAGES);
        assert_eq!(messages[0].created_at, 5);
    }

    #[test]
    fn is_empty_without_a_history() {
        assert!(take_imported_history(&mut json!(null)).is_empty());
    }
}
