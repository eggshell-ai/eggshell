//! Temporary live check against the configured provider (deleted after use).

use eggshell_lib::config::{AppConfig, ProviderConfig};
use eggshell_lib::llm::{LLMMessage, LLMMessageRole, LLMService, Tool};
use eggshell_lib::providers;

fn provider() -> Option<ProviderConfig> {
    let path = std::env::var("EGGSHELL_CONFIG").ok()?;
    let text = std::fs::read_to_string(path).ok()?;
    let config: AppConfig = serde_yaml::from_str(&text).ok()?;
    config
        .providers
        .into_iter()
        .find(|provider| provider.provider_type() == "openai")
}

fn tool_call_assistant(reasoning: Option<&str>) -> LLMMessage {
    LLMMessage {
        role: LLMMessageRole::Assistant,
        content: String::new(),
        tool_calls: Some(vec![serde_json::json!({
            "id": "call_1",
            "type": "function",
            "function": { "name": "read_schema", "arguments": { "resource": "sales" } }
        })]),
        reasoning: reasoning.map(str::to_string),
        ..Default::default()
    }
}

fn conversation(reasoning: Option<&str>) -> Vec<LLMMessage> {
    vec![
        LLMMessage {
            role: LLMMessageRole::System,
            content: "Be terse.".to_string(),
            ..Default::default()
        },
        LLMMessage {
            role: LLMMessageRole::User,
            content: "Read the sales schema.".to_string(),
            ..Default::default()
        },
        tool_call_assistant(reasoning),
        LLMMessage {
            role: LLMMessageRole::Tool,
            content: "{\"ok\":true}".to_string(),
            tool_call_id: Some("call_1".to_string()),
            ..Default::default()
        },
    ]
}

#[tokio::test]
async fn legacy_history_without_reasoning_is_accepted() {
    let Some(config) = provider() else { return };
    let service = providers::build_service(&config).expect("service");
    let tools: Vec<Box<dyn Tool>> = Vec::new();

    let response = service
        .execute_prompt_with_tools_cancellable(&conversation(None), &tools, None, None, None)
        .await
        .expect("legacy history must be accepted after the placeholder retry");
    println!("legacy answer: {response}");
}

#[tokio::test]
async fn streamed_reasoning_is_captured_and_echoed() {
    let Some(config) = provider() else { return };
    let service = providers::build_service(&config).expect("service");
    let tools: Vec<Box<dyn Tool>> = Vec::new();

    let first = service
        .execute_prompt_with_tools_cancellable(
            &conversation(Some("placeholder reasoning")),
            &tools,
            None,
            None,
            None,
        )
        .await
        .expect("request with reasoning");
    let reasoning = first["reasoning"].as_str().unwrap_or_default().to_string();
    println!("captured reasoning: {reasoning:?}");
    assert!(!reasoning.is_empty(), "reasoning deltas must be captured");
}
