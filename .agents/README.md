# Agent skills

Project skills for coding agents. Each folder holds one skill (`SKILL.md` plus its own files).
Copied from each skill's source repository rather than installed through a CLI, so nothing here runs on install.

| Skill | Source | Use |
|---|---|---|
| correcting-mistakes | github.com/sawyer-middeleer/dot-claude (plugins/compound) | Fix an instruction file after a confirmed instruction defect |
| backend-development | github.com/mrgoonie/claudekit-skills (.claude/skills, MIT) | Backend design, security and testing references |
| browser-use | github.com/browser-use/browser-use (skills/browser-use, MIT) | Browser automation via the `browser-use` CLI (install separately: `uv tool install browser-use`) |
| dribbble-frontend | github.com/nickthelegend/dribbble-frontend | Frontend design workflow; the image library is private and not included (set `DRIBBBLE_LIB`) |

Claude Code reads project skills from `.claude/skills/`; to use these there, copy or link them:
`mkdir -p .claude && ln -s ../.agents/skills .claude/skills` (WSL/macOS/Linux).
