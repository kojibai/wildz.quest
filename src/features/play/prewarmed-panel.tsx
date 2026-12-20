'use client';
import { createElement, useEffect, useState, type ComponentType, type ReactNode } from 'react';

/** Share one module request between background preparation and a real open.
 * Keep only the component, never a player's props or a mounted form. */
export function createPrewarmedPanel<Props extends object>(loader: () => Promise<ComponentType<Props>>, Loading?: () => ReactNode) {
  let ready: ComponentType<Props> | null = null;
  let pending: Promise<ComponentType<Props>> | null = null;

  function load() {
    return pending ??= loader().then(component => {
      ready = component;
      return component;
    }).catch(cause => {
      pending = null;
      throw cause;
    });
  }

  // Start cold imports only on the client. Reveal the resolved component
  // directly, without a second lazy/Suspense reveal after the bytes arrive.
  function Cold(props: Props) {
    const [result, setResult] = useState<{ component: ComponentType<Props> } | { error: unknown } | null>(null);
    useEffect(() => {
      let active = true;
      load().then(
        component => { if (active) setResult({ component }); },
        error => { if (active) setResult({ error }); }
      );
      return () => { active = false; };
    }, []);
    if (!result) return Loading ? createElement(Loading) : null;
    if ('error' in result) throw result.error;
    return createElement(result.component, props);
  }

  function Panel(props: Props) {
    // Keep the same parent for this mount so later renders retain form state.
    const [Mounted] = useState<ComponentType<Props>>(() => ready ?? Cold);
    return createElement(Mounted, props);
  }
  return { Panel, load };
}
