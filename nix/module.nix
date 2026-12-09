# NixOS / Home Manager: `programs.fuwa-note.enable = true;`
{
  config,
  lib,
  pkgs,
  ...
}:

let
  cfg = config.programs.fuwa-note;
in
{
  options.programs.fuwa-note = {
    enable = lib.mkEnableOption "Fuwa Note, one soft page of notes a day";

    package = lib.mkOption {
      type = lib.types.package;
      default =
        pkgs.fuwa-note or (lib.throw "programs.fuwa-note.enable needs pkgs.fuwa-note — add inputs.fuwa-note.overlays.default to nixpkgs.");
      defaultText = "pkgs.fuwa-note";
      description = "The Fuwa Note package to install.";
    };

    autostart = lib.mkOption {
      type = lib.types.bool;
      default = false;
      description = "Add Fuwa Note to the graphical session autostart.";
    };

    openFirewall = lib.mkOption {
      type = lib.types.bool;
      default = true;
      description = ''
        Open TCP port 47331 (sync) and UDP port 47332 (device discovery on the LAN).
        The app still refuses traffic from outside the local network.
      '';
    };
  };

  config =
    let
      autostartEntry = {
        name = "fuwa-note";
        genericName = "Fuwa Note";
        comment = "One soft page of notes a day";
        exec = lib.getExe cfg.package;
        terminal = false;
        type = "Application";
        categories = [ "Office" ];
      };
    in
    lib.mkIf cfg.enable {
      environment.systemPackages = lib.mkIf (lib.hasAttr "environment" config) [ cfg.package ];

      networking.firewall = lib.mkIf (cfg.openFirewall && lib.hasAttr "networking" config) {
        allowedTCPPorts = [ 47331 ];
        allowedUDPPorts = [ 47332 ];
      };

      systemd.user.services.fuwa-note-autostart = lib.mkIf (cfg.autostart && lib.hasAttr "systemd" config) {
        description = "Fuwa Note autostart";
        wantedBy = [ "graphical-session.target" ];
        serviceConfig = {
          Type = "exec";
          ExecStart = lib.getExe cfg.package;
          Restart = "no";
        };
      };

      xdg.autostart = lib.mkIf (cfg.autostart && lib.hasAttr "xdg" config) {
        programs.fuwa-note = autostartEntry;
      };
    };
}