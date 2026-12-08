/**
 * Hidden terminal prompts shared by the provisioning CLIs (passwords are never echoed, logged or
 * stored in shell history).
 */
/** Reads a line from the TTY without echoing it. */
export function promptHidden(question: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const stdin = process.stdin;
    if (!stdin.isTTY) {
      reject(new Error("Terminal tidak interaktif: set ADMIN_PASSWORD lewat environment."));
      return;
    }
    process.stdout.write(question);
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const char of chunk) {
        if (char === "\r" || char === "\n" || char === "\u0004") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        }
        if (char === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\n");
          process.exit(130);
        }
        if (char === "\u007f" || char === "\b") value = value.slice(0, -1);
        else value += char;
      }
    };
    stdin.on("data", onData);
  });
}

export async function promptConfirmed(label: string, optional: boolean): Promise<string | undefined> {
  const first = await promptHidden(`${label}${optional ? " (Enter untuk lewati)" : ""}: `);
  if (optional && first === "") return undefined;
  const second = await promptHidden(`Ulangi ${label.toLowerCase()}: `);
  if (first !== second) throw new Error(`${label}: input tidak sama.`);
  return first;
}
