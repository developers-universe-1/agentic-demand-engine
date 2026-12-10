# Agent workflow examples

Use the same `name` and `arguments` in MCP `tools/call` or as the JSON body for authenticated `POST /api/tools` on your own deployment. These examples use fictitious people and example.org URLs. The tool results are stateless; pass returned data explicitly into the next tool.

## Find a buying signal

```json
{"name":"find_signals","arguments":{"signals":[{"id":"signal-1","person_id":"person-1","type":"hiring","text":"Hiring our first sales engineer","occurred_at":"2026-12-10T12:00:00Z","source_url":"https://example.org/posts/1","profile_url":"https://example.org/people/1"}],"keywords":["sales"],"since":"2026-12-01T00:00:00Z"}}
```

## Score fit

```json
{"name":"score_icp","arguments":{"records":[{"name":"Example Person","title":"CTO","industry":"SaaS"}],"criteria":{"titles":["CTO"],"industries":["SaaS"]}}}
```

## Inspect supplied contact evidence

```json
{"name":"assess_contacts","arguments":{"contacts":[{"person_id":"person-1","email":"person@example.org","evidence":[{"field":"email","value":"person@example.org","status":"unknown","provider":"authorized-export","checked_at":"2026-12-10T12:00:00Z"}]}]}}
```

This remains unknown. The tool never upgrades a missing provider result to verified.

## Draft from the signal

```json
{"name":"draft_outreach","arguments":{"person_name":"Example Person","signal":{"id":"signal-1","person_id":"person-1","type":"hiring","text":"Hiring our first sales engineer","occurred_at":"2026-12-10T12:00:00Z","source_url":"https://example.org/posts/1"},"opening":"Hello","offer":"We help teams document technical sales workflows.","call_to_action":"Would a short overview help?","channel":"email"}}
```

## Plan channel steps

```json
{"name":"plan_sequence","arguments":{"person_id":"person-1","start_at":"2026-12-11T12:00:00Z","suppressed":false,"has_replied":false,"steps":[{"channel":"linkedin","delay_hours":24,"body":"Human-reviewed connection draft"},{"channel":"email","delay_hours":48,"body":"Human-reviewed follow-up draft"}]}}
```

The second step is planned for December 13. No delivery is scheduled. Pass the real suppression/reply state and recheck it in any sender adapter.

## Process replies

```json
{"name":"organize_inbox","arguments":{"messages":[{"id":"reply-1","person_id":"person-1","channel":"email","text":"Interested, can we schedule a call?","received_at":"2026-12-11T16:00:00Z","follow_up_at":"2026-12-12T12:00:00Z"}]}}
```

This is flagged as potential interest for review. No notification or meeting is created.

## Calculate campaign metrics

```json
{"name":"campaign_analytics","arguments":{"events":[{"id":"event-1","person_id":"person-1","campaign":"technical-sales","sender":"operator-1","offer":"workflow-guide","channel":"email","type":"sent"},{"id":"event-2","person_id":"person-1","campaign":"technical-sales","sender":"operator-1","offer":"workflow-guide","channel":"email","type":"positive_reply"}]}}
```

The example returns one sent recipient and response_rate=1. It is an arithmetic example, not a performance forecast.

For persistent recurring JSON/RSS monitoring, see INTENT_MONITOR.md and examples/monitor-config.json in the repository. Those operations are stateful; the workflow examples above remain stateless.
