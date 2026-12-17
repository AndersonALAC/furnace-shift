using UnrealBuildTool;
public class TapTools:ModuleRules {
 public TapTools(ReadOnlyTargetRules target):base(target) {
 PCHUsage=PCHUsageMode.UseExplicitOrSharedPCHs;
 PrivateDependencyModuleNames.AddRange(new[]{"Core","CoreUObject","Engine","InputCore","AssetRegistry","BlueprintGraph","Kismet","KismetCompiler","UnrealEd","UMG","RawMesh","RenderCore","Json","SlateCore","ImageWrapper"});
 }
}
