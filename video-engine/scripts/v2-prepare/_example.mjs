// Example prepare hook (skipped by the loader because of the leading underscore). Copy it to a file name without "_" to activate a real hook.
// A hook receives the whole manifest and returns it, possibly changed. It may write files into ctx.publicDir (served to the bundle as staticFile()).
export async function prepare(manifest, ctx) {
  void ctx; // {root, publicDir, work, log, framesBase, stillsOnly}
  return manifest; // nothing to prepare
}
