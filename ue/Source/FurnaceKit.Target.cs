using UnrealBuildTool;
public class FurnaceKitTarget:TargetRules {
 public FurnaceKitTarget(TargetInfo target):base(target) {
 Type=TargetType.Game;
 DefaultBuildSettings=BuildSettingsVersion.V2;
 ExtraModuleNames.Add("TapTools");
 }
}
