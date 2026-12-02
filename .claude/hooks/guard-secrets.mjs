#!/usr/bin/env node
// PreToolUse hook: blocks writes of secret files and content that looks like an API key.
// Exit code 2 = block the tool call and show stderr to Claude.
let raw = "";
process.stdin.on("data", (d) => (raw += d));
process.stdin.on("end", () => {
  let input;
  try { input = JSON.parse(raw); } catch { process.exit(0); }
  const ti = input.tool_input || {};
  const path = String(ti.file_path || "");
  const content = String(ti.content ?? ti.new_string ?? "");

  if (/(^|[\\/])\.env(\.(?!example$)[^\\/]*)?$/.test(path) || /\.(pem|key|p12|pfx)$/i.test(path)) {
    console.error(`Blocked: ${path} looks like a secrets file. Ask the user to create it themselves.`);
    process.exit(2);
  }
  const patterns = [
    /sk-ant-[A-Za-z0-9_-]{20,}/, /sk-[A-Za-z0-9]{32,}/, /AKIA[0-9A-Z]{16}/,
    /ghp_[A-Za-z0-9]{36}/, /github_pat_[A-Za-z0-9_]{40,}/, /AIza[0-9A-Za-z_-]{35}/,
    /-----BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY-----/,
  ];
  if (patterns.some((re) => re.test(content))) {
    console.error("Blocked: content contains what looks like a hard-coded secret. Read it from process.env / .env.local instead.");
    process.exit(2);
  }
  process.exit(0);
});
