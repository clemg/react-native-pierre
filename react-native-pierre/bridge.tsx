import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { WebView, type WebViewMessageEvent, type WebViewProps } from 'react-native-webview';
import { TEMPLATE } from './runtime';

const REACT_VERSION = React.version;
const SOURCE: WebViewProps['source'] = { html: TEMPLATE, baseUrl: 'https://esm.sh/' };

export type FactoryDescriptor = {
  __factory: string;
  spec: string;
  args?: readonly unknown[];
  new?: boolean;
};

export type WrapperSpec = {
  spec: string;
  name: string;
  props?: Record<string, unknown>;
};

export type WrapOptions = {
  // Wraps the rendered element in a provider component (e.g. WorkerPoolContextProvider)
  wrapWith?: WrapperSpec;
  // Initial height before the first size report from the WebView
  minHeight?: number;
};

/** Builds a descriptor resolved to `module[name](...args)` on the WebView side */
export const factory = (
  spec: string,
  name: string,
  ...args: readonly unknown[]
): FactoryDescriptor => ({ __factory: name, spec, args });

type StyleProps = { style?: StyleProp<ViewStyle> };
type Callback = (...args: any[]) => void;

/** Each prop slot accepts either its real type or a `FactoryDescriptor` (which
 *  the WebView runtime resolves into an instance before the component sees it) */
export type WrappedProps<P> = { [K in keyof P]: P[K] | FactoryDescriptor } & StyleProps;

type SplitProps = {
  serializable: Record<string, unknown>;
  callbacks: Record<string, Callback>;
};

/** Separate JSON-safe props from function callbacks. Only the JSON side
 *  crosses the bridge; callbacks are dispatched here by key */
function splitProps(props: Record<string, any>): SplitProps {
  const serializable: Record<string, unknown> = {};
  const callbacks: Record<string, Callback> = {};
  for (const [key, value] of Object.entries(props)) {
    if (key === 'style') continue;
    if (typeof value === 'function') callbacks[key] = value;
    else serializable[key] = value;
  }
  return { serializable, callbacks };
}

/** Messages the WebView runtime posts back to the host. made up protocol */
type HostMessage =
  | { type: 'init' }
  | { type: 'size'; height: number }
  | { type: 'callback'; key: string; args: any[] }
  | { type: 'error'; message: string };

function postToWebView(ref: React.RefObject<WebView | null>, message: object): void {
  const script = `window.__pierre?.(${JSON.stringify(message)}); true;`;
  ref.current?.injectJavaScript(script);
}

function usePierreBridge(
  spec: string,
  componentName: string,
  options: WrapOptions,
  props: Record<string, any>,
) {
  const webViewRef = useRef<WebView>(null);
  const isMountedRef = useRef(false);
  const minHeight = options.minHeight ?? 60;
  const [height, setHeight] = useState(minHeight);

  // Recompute splits every render: both pieces are cheap and need fresh
  // callback identities for dispatch
  const { serializable, callbacks } = splitProps(props);
  const serializedProps = useMemo(() => JSON.stringify(serializable), [serializable]);
  const cbsKey = Object.keys(callbacks).sort().join('|');
  const callbackKeys = useMemo(() => (cbsKey ? cbsKey.split('|') : []), [cbsKey]);

  // Keep the latest callback map reachable without invalidating onMessage
  const callbacksRef = useRef(callbacks);
  callbacksRef.current = callbacks;

  // Push prop changes to the live React root inside the WebView. Suppressed
  // until init: the mount message itself carries the latest props
  useEffect(() => {
    if (!isMountedRef.current) return;
    postToWebView(webViewRef, {
      type: 'props',
      props: JSON.parse(serializedProps),
      cbs: callbackKeys,
    });
  }, [serializedProps, callbackKeys]);

  const onMessage = useCallback((event: WebViewMessageEvent) => {
    let message: HostMessage;
    try { message = JSON.parse(event.nativeEvent.data); } catch { return; }

    switch (message.type) {
      case 'init':
        postToWebView(webViewRef, {
          type: 'mount',
          reactVersion: REACT_VERSION,
          spec,
          name: componentName,
          wrap: options.wrapWith,
          props: JSON.parse(serializedProps),
          cbs: callbackKeys,
        });
        isMountedRef.current = true;
        return;
      case 'size': {
        const next = Math.max(minHeight, Math.ceil(message.height || 1));
        setHeight(prev => (Math.abs(prev - next) < 2 ? prev : next));
        return;
      }
      case 'callback':
        callbacksRef.current[message.key]?.(...(message.args ?? []));
        return;
      case 'error':
        console.error('[pierre]', message.message);
        return;
    }
  }, [spec, componentName, options.wrapWith, serializedProps, callbackKeys, minHeight]);

  return { webViewRef, height, onMessage };
}

/** Wraps a web React component so it renders inside a React Native WebView
 *  with the same prop API. Function props become postMessage callbacks;
 *  values built with `factory(...)` are resolved into model instances on the
 *  WebView side before reaching the component */
export function wrap<P extends object>(
  spec: string,
  componentName: string,
  options: WrapOptions = {},
) {
  return function PierreComponent(props: WrappedProps<P>) {
    const { webViewRef, height, onMessage } = usePierreBridge(
      spec,
      componentName,
      options,
      props as Record<string, any>,
    );

    return (
      <View style={[{ height, overflow: 'hidden' }, props.style]}>
        <WebView
          ref={webViewRef}
          source={SOURCE}
          onMessage={onMessage}
          originWhitelist={['*']}
          javaScriptEnabled
          domStorageEnabled
          cacheEnabled
          mixedContentMode="always"
          setSupportMultipleWindows={false}
          scrollEnabled={false}
          androidLayerType="hardware"
          style={styles.webview}
        />
      </View>
    );
  };
}

const styles = StyleSheet.create({
  webview: { backgroundColor: 'transparent', flex: 1 },
});
