# Sourced by the run scripts. Loads backend/.env (or $AM_ENV_FILE) with the same rules as auditmesh/envfile.py:
# values already set in the shell win, blank values count as unset, `#` comments and quotes are allowed.
am_load_env() {
  local file="${AM_ENV_FILE:-$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)/.env}"
  [ -f "$file" ] || { echo "note: $file not found, using defaults (cp .env.example .env)" >&2; return 0; }
  local line key val
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    line="${line#"${line%%[![:space:]]*}"}"
    [[ -z "$line" || "$line" == \#* || "$line" != *=* ]] && continue
    line="${line#export }"
    key="${line%%=*}"; key="${key//[[:space:]]/}"
    val="${line#*=}"; val="${val#"${val%%[![:space:]]*}"}"
    [[ "$key" =~ ^[A-Za-z_][A-Za-z0-9_]*$ ]] || continue
    if [[ "$val" =~ ^\"(.*)\"$ || "$val" =~ ^\'(.*)\'$ ]]; then
      val="${BASH_REMATCH[1]}"
    else
      val="${val%%[[:space:]]#*}"; val="${val%"${val##*[![:space:]]}"}"
    fi
    if [ -z "${!key:-}" ] && [ -n "$val" ]; then export "$key=$val"; fi
  done < "$file"
}
am_load_env
# Prefer the project venv and user-installed Foundry/solc when present.
_am_backend="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
[ -d "$HOME/.local/bin" ] && case ":$PATH:" in *":$HOME/.local/bin:"*) ;; *) export PATH="$HOME/.local/bin:$PATH";; esac
if [ -z "${VIRTUAL_ENV:-}" ]; then
  for _v in "${AM_VENV:-}" "$_am_backend/.venv" "$HOME/.venvs/auditmesh"; do
    [ -n "$_v" ] && [ -x "$_v/bin/python" ] && { export PATH="$_v/bin:$PATH"; break; }
  done
fi
PYTHON="${PYTHON:-$(command -v python || command -v python3)}"
