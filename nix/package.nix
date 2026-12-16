# Fuwa Note for Linux (Nix / NixOS). fuwa-core comes from the flake input as sibling ../fuwa-core.
{
  lib,
  pkgs,
  stdenv,
  rustPlatform,
  cargo-tauri,
  nodejs,
  importNpmLock,
  pkg-config,
  wrapGAppsHook3,
  runCommand,
  fuwa-core,
  coreLib,
  fuwaSyncd,
}:

let
  noteRoot = ../.;
  appDir = "${noteRoot}/app";
  version = (lib.importJSON "${appDir}/package.json").version;
  hostTriple = stdenv.hostPlatform.rust.rustcTarget;

  noteFiltered = lib.fileset.toSource {
    root = noteRoot;
    fileset = lib.fileset.difference noteRoot (
      lib.fileset.unions (
        map lib.fileset.maybeMissing [
          (noteRoot + "/app/node_modules")
          (noteRoot + "/app/build")
          (noteRoot + "/app/.svelte-kit")
          (noteRoot + "/app/src-tauri/target")
          (noteRoot + "/app/src-tauri/gen/android")
          (noteRoot + "/signing")
          (noteRoot + "/apk")
          (noteRoot + "/release")
          (noteRoot + "/result")
          (noteRoot + "/.git")
        ]
      )
    );
  };

  combinedSrc = runCommand "fuwa-note-src" { } ''
    mkdir -p $out/fuwa-note $out/fuwa-core
    cp -r ${noteFiltered}/* $out/fuwa-note/
    cp -r ${coreLib.flakeSource}/* $out/fuwa-core/
  '';

  linuxDeps = coreLib.tauriLinuxDeps pkgs;
in

rustPlatform.buildRustPackage (finalAttrs: {
  pname = "fuwa-note";
  inherit version;
  src = combinedSrc;

  cargoLock.lockFile = "${noteRoot}/app/src-tauri/Cargo.lock";
  npmRoot = "fuwa-note/app";
  npmDeps = importNpmLock {
    npmRoot = noteRoot + "/app";
  };

  cargoRoot = "fuwa-note/app/src-tauri";
  buildAndTestSubdir = finalAttrs.cargoRoot;

  nativeBuildInputs = [
    cargo-tauri.hook
    nodejs
    importNpmLock.npmConfigHook
    pkg-config
    wrapGAppsHook3
  ];

  buildInputs = lib.filter (drv: drv != wrapGAppsHook3) linuxDeps;

  postPatch = ''
    substituteInPlace fuwa-note/app/src-tauri/tauri.conf.json \
      --replace-fail 'npm run build:syncd && npm run build' 'npm run build'
  '';

  preBuild = ''
    chmod u+w fuwa-core
    ln -sfn "$(pwd)/fuwa-note/app/node_modules" "$(pwd)/fuwa-core/node_modules"
    pushd fuwa-note/app
    node scripts/prepare-syncd.mjs
    install -Dm755 ${fuwaSyncd}/bin/fuwa-syncd "src-tauri/binaries/fuwa-syncd-${hostTriple}"
    popd
  '';

  tauriBundleType = "deb";

  preFixup = ''
    gappsWrapperArgs+=(--set-default WEBKIT_DISABLE_DMABUF_RENDERER 1)
  '';

  doCheck = false;

  meta = {
    description = "One soft page of notes a day";
    homepage = "https://github.com/Novuchuu/fuwa-note";
    license = lib.licenses.mit;
    mainProgram = "fuwa-note";
    platforms = lib.platforms.linux;
  };
})