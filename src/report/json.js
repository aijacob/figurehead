/**
 * Stable JSON output. Agents and the GitHub Action read this.
 * @param {import('../audit.js').AuditResult} result
 */
export function formatJson(result) {
  return JSON.stringify({ schemaVersion: 1, ...result }, null, 2) + '\n';
}
