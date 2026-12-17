using UnrealBuildTool;
public class FurnaceKitEditorTarget:TargetRules {
 public FurnaceKitEditorTarget(TargetInfo target):base(target) {
 Type=TargetType.Editor;
 DefaultBuildSettings=BuildSettingsVersion.V2;
 ExtraModuleNames.Add("TapTools");
 }
}
