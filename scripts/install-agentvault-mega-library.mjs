#!/usr/bin/env node

// Keep the old entry point fail-closed for anyone with a saved install command.
console.error("Mega Collection imports are retired. Review individual Markdown definitions in Agent Vault. See library/README.md.");
process.exitCode = 1;
