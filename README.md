# react-native-pierre-demo

Expo app that demos `@pierre/diffs` inside React Native. The diff components are
web React components, so they run inside a `react-native-webview` that
lazy-loads them (and React itself) from esm.sh. A small bridge in
`react-native-pierre/` exposes them as native-feeling RN components.

Run with `npm start` then open in Expo Go (or `i` / `a` for simulators).

Not tested yet, but this should also work for [Trees](https://trees.software)

##### note 1: this is just a silly experiment for me, it's and clanker-powered slop that has quite a few (very?) bad practice, just for fun

##### note 2: the App.tsx file is fully clanker made from the [Diffs homepage](https://diffs.com)
