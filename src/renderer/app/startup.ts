import { useEffect, useState } from "react";
import type { DesktopBridge, DesktopEnvironment } from "../../shared/ipc.types";

export interface StartupState {
  loaded: boolean;
  version: string | null;
  environment: DesktopEnvironment;
  apiBaseUrl: string | null;
}

const INITIAL: StartupState = {
  loaded: false,
  version: null,
  environment: "production",
  apiBaseUrl: null,
};

/** Read-only startup facts from the main process (version, environment, API address). */
export function useStartupInfo(bridge: DesktopBridge | null): StartupState {
  const [state, setState] = useState<StartupState>(INITIAL);
  useEffect(() => {
    let active = true;
    if (!bridge) {
      setState({ ...INITIAL, loaded: true });
      return;
    }
    bridge
      .getStartupInfo()
      .then((info) => {
        if (!active) return;
        setState({
          loaded: true,
          version: info.version,
          environment: info.environment,
          apiBaseUrl: info.config.ok ? info.config.data.apiBaseUrl : null,
        });
      })
      .catch(() => {
        if (active) setState({ ...INITIAL, loaded: true });
      });
    return () => {
      active = false;
    };
  }, [bridge]);
  return state;
}
