#!/usr/bin/env node
// Environment check: reports installed versions of studio tools (does not install anything).
import { execSync } from "node:child_process";
const run = (c) => { try { return execSync(c, { stdio: ["ignore", "pipe", "ignore"] }).toString().trim().split("\n")[0]; } catch { return null; } };
const isWin = process.platform === "win32";
const checks = [
  ["Node.js", "node -v", "A"], ["npm", "npm -v", "A"], ["Git", "git --version", "A"],
  ["Python", isWin ? "py --version" : "python3 --version", "A"], ["Claude Code", "claude --version", "A"],
  ["GitHub CLI", "gh --version", "B"], ["FFmpeg", "ffmpeg -version", "B"], ["VS Code", "code --version", "B"],
  ["Blender", "blender --version", "C"], ["NVIDIA driver", "nvidia-smi --query-gpu=name,driver_version,memory.total --format=csv,noheader", "C"],
  ["Playwright", "npx --no-install playwright --version", "A"], ["WSL", isWin ? "wsl --status" : "echo n/a", "D"],
];
console.log(`Platform: ${process.platform} ${process.arch}\n`);
for (const [name, cmd, prio] of checks) {
  const v = run(cmd);
  console.log(`${v ? "✓" : "✗"} [${prio}] ${name.padEnd(14)} ${v ?? "not found"}`);
}
console.log("\nPriority A = required now, B = big capability gain, C = specific use. See documentation/setup-windows.md");
