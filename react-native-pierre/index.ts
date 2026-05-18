import type {
  FileDiffProps,
  FileProps,
  MultiFileDiffProps,
  PatchDiffProps,
  UnresolvedFileProps,
} from '@pierre/diffs/react';

import { wrap } from './bridge';

export { wrap, factory } from './bridge';
export type { FactoryDescriptor, WrapperSpec, WrapOptions, WrappedProps } from './bridge';

export const File = wrap<FileProps<unknown>>('@pierre/diffs/react', 'File');
export const FileDiff = wrap<FileDiffProps<unknown>>('@pierre/diffs/react', 'FileDiff');
export const MultiFileDiff = wrap<MultiFileDiffProps<unknown>>('@pierre/diffs/react', 'MultiFileDiff');
export const PatchDiff = wrap<PatchDiffProps<unknown>>('@pierre/diffs/react', 'PatchDiff');
export const UnresolvedFile = wrap<UnresolvedFileProps<unknown>>('@pierre/diffs/react', 'UnresolvedFile');
