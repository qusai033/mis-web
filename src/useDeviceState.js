// Polls a node's reported state. The UI renders ONLY what the device reports.
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api';

export function useDeviceState(deviceId, intervalMs = 3000) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const timer = useRef();

  const refresh = useCallback(async () => {
    try {
      setState(await api(`/devices/${deviceId}/state`));
      setError(null);
    } catch (e) {
      setError(e.message || 'Unable to retrieve device data.');
    }
  }, [deviceId]);

  useEffect(() => {
    refresh();
    timer.current = setInterval(refresh, intervalMs);
    return () => clearInterval(timer.current);
  }, [refresh, intervalMs]);

  return { state, error, refresh };
}
