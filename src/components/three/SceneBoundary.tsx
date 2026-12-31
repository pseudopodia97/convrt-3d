"use client";

import {
  Component,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

export function SceneLoading() {
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink" role="status">
      <div className="flex flex-col items-center gap-4">
        <span className="h-px w-40 overflow-hidden bg-line">
          <span className="block h-full w-1/3 animate-sweep bg-gold motion-reduce:animate-none" />
        </span>
        <span className="text-sm text-stone">Preparing the scene</span>
      </div>
    </div>
  );
}

function SceneMessage({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-ink p-8 text-center" role="alert">
      <div className="max-w-sm">
        <p className="font-display text-2xl text-ivory">{title}</p>
        <p className="mt-3 text-sm text-stone">{detail}</p>
      </div>
    </div>
  );
}

let webgl2: boolean | undefined;
function hasWebGL2() {
  if (webgl2 === undefined) {
    const gl = document.createElement("canvas").getContext("webgl2");
    webgl2 = gl !== null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  }
  return webgl2;
}
const noSubscription = () => () => {};

class SceneErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <SceneMessage
        title="The 3D view didn't load"
        detail="Check your connection, then reload the page."
      />
    );
  }
}

/**
 * Next.js hides a page you navigate away from instead of unmounting it, and R3F destroys the
 * WebGL context when effects clean up. Dropping the canvas while hidden, and mounting a new one
 * on return, frees the GPU and avoids reusing a dead context.
 */
function useVisible() {
  const [visible, setVisible] = useState(false);
  useLayoutEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- tracks Activity visibility
    setVisible(true);
    return () => setVisible(false);
  }, []);
  return visible;
}

export function SceneBoundary({ children }: { children: ReactNode }) {
  const visible = useVisible();
  const supported = useSyncExternalStore(noSubscription, hasWebGL2, () => true);
  if (!supported) {
    return (
      <SceneMessage
        title="This view needs WebGL 2"
        detail="Update your browser or turn on hardware acceleration to explore in 3D."
      />
    );
  }
  return <SceneErrorBoundary>{visible ? children : <SceneLoading />}</SceneErrorBoundary>;
}
