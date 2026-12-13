/**
 * The preparation is free text (US-05): every non-empty line becomes one numbered step.
 * The numbers are drawn by the view, not part of the text.
 */
export function splitSteps(instructions: string): string[] {
  return instructions
    .split(/\r\n|\r|\n/)
    .map((line) => line.trim())
    .filter((line) => line !== "");
}
