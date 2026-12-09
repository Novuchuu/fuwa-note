{
  description = "Fuwa Note: one soft page of notes a day (Linux desktop via Nix)";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    fuwa-core.url = "github:Novuchuu/fuwa-core";
  };

  outputs =
    {
      self,
      nixpkgs,
      fuwa-core,
    }:
    let
      systems = [ "x86_64-linux" ];
      forAll =
        f:
        nixpkgs.lib.genAttrs systems (
          system:
          f {
            inherit system;
            pkgs = import nixpkgs {
              inherit system;
              config.allowUnfree = false;
            };
            coreLib = fuwa-core.lib.${system};
          }
        );
      packageFor =
        {
          system,
          pkgs,
          coreLib,
        }:
        pkgs.callPackage ./nix/package.nix {
          inherit fuwa-core coreLib;
          fuwaSyncd = fuwa-core.packages.${system}.fuwa-syncd;
        };
    in
    {
      packages = forAll (
        {
          pkgs,
          coreLib,
          system,
        }:
        let
          fuwa-note = packageFor {
            inherit pkgs coreLib system;
          };
        in
        {
          inherit fuwa-note;
          default = fuwa-note;
        }
      );

      apps = forAll (
        {
          system,
          ...
        }:
        {
          default = {
            type = "app";
            program = "${self.packages.${system}.default}/bin/fuwa-note";
          };
        }
      );

      devShells = forAll (
        {
          pkgs,
          coreLib,
          system,
          ...
        }:
        {
          default = pkgs.mkShell {
            packages = with pkgs; [
              nodejs_22
              cargo
              rustc
            ]
            ++ coreLib.tauriLinuxDeps pkgs
            ++ [ fuwa-core.packages.${system}.fuwa-syncd ];

            shellHook = ''
              echo "fuwa-note dev shell (Node 22, Rust, Tauri Linux deps, fuwa-syncd on PATH)"
              export PATH="${fuwa-core.packages.${system}.fuwa-syncd}/bin:$PATH"
            '';
          };
        }
      );

      overlays.default = final: prev: {
        fuwa-note = packageFor {
          pkgs = final;
          coreLib = fuwa-core.lib.${final.stdenv.hostPlatform.system};
          system = final.stdenv.hostPlatform.system;
        };
      };

      nixosModules.default = ./nix/module.nix;

      homeManagerModules.default =
        { config, lib, pkgs, ... }:
        {
          imports = [ ./nix/module.nix ];
          config = lib.mkIf config.programs.fuwa-note.enable {
            home.packages = [ config.programs.fuwa-note.package ];
          };
        };
    };
}