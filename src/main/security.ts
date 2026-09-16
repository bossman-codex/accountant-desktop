export const secureWebPreferences = {
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: true,
  webSecurity: true,
  webviewTag: false,
} as const;

export interface SenderIdentity {
  knownWindow: boolean;
  mainFrame: boolean;
  url: string;
  argumentCount: number;
}

/**
 * Every IPC request must come from the main frame of a window we created,
 * showing exactly the bundled renderer document, with exactly the expected
 * argument count. Hash routing does not change the trusted document.
 */
export function trustedSender(
  sender: SenderIdentity,
  expectedUrl: string,
  expectedArguments = 0,
): boolean {
  return (
    sender.knownWindow &&
    sender.mainFrame &&
    sender.argumentCount === expectedArguments &&
    sender.url.split("#")[0] === expectedUrl
  );
}
