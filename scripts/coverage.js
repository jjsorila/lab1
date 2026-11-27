export function printCoverage(label, totals) {
  console.log('File | % Stmts | % Branch | % Funcs | % Lines');
  console.log(`${label} | ${totals.statements.pct} | ${totals.branches.pct} | ${totals.functions.pct} | ${totals.lines.pct}`);
}
