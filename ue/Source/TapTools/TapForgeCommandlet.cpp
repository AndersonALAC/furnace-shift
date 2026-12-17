#include "TapForgeCommandlet.h"
#include "AssetRegistry/AssetRegistryModule.h"
#include "Components/StaticMeshComponent.h"
#include "Components/WidgetComponent.h"
#include "Components/PointLightComponent.h"
#include "Components/PostProcessComponent.h"
#include "Materials/MaterialExpressionSceneTexture.h"
#include "Materials/MaterialExpressionCameraPositionWS.h"
#include "Materials/MaterialExpressionWorldPosition.h"
#include "Materials/MaterialExpressionCustom.h"
#include "Engine/BlueprintGeneratedClass.h"
#include "Engine/SCS_Node.h"
#include "Engine/SimpleConstructionScript.h"
#include "Engine/StaticMesh.h"
#include "Engine/World.h"
#include "Engine/Texture2D.h"
#include "IImageWrapperModule.h"
#include "IImageWrapper.h"
#include "Kismet2/BlueprintEditorUtils.h"
#include "Kismet2/KismetEditorUtilities.h"
#include "EdGraphSchema_K2.h"
#include "K2Node_CustomEvent.h"
#include "K2Node_VariableGet.h"
#include "K2Node_CallFunction.h"
#include "K2Node_CallArrayFunction.h"
#include "K2Node_ConvertAsset.h"
#include "Kismet/KismetArrayLibrary.h"
#include "Sound/SoundBase.h"
#include "Kismet/KismetSystemLibrary.h"
#include "Materials/Material.h"
#include "Materials/MaterialExpressionTextureSampleParameter2D.h"
#include "Materials/MaterialExpressionTextureCoordinate.h"
#include "Materials/MaterialExpressionSubtract.h"
#include "Materials/MaterialExpressionConstant.h"
#include "Materials/MaterialExpressionAppendVector.h"
#include "Materials/MaterialExpressionNormalize.h"
#include "Materials/MaterialExpressionVertexColor.h"
#include "Materials/MaterialExpressionMultiply.h"
#include "Misc/PackageName.h"
#include "Misc/FileHelper.h"
#include "RawMesh.h"
#include "EdGraph/EdGraphNode.h"
#include "Sound/SoundCue.h"
#include "Sound/SoundAttenuation.h"
#include "Sound/SoundNodeMixer.h"
#include "Sound/SoundNodeModulatorContinuous.h"
#include "Sound/SoundNodeWaveParam.h"
#include "Serialization/JsonSerializer.h"
#include "UObject/Package.h"
#include "UObject/UnrealType.h"
#include "Modules/ModuleManager.h"

IMPLEMENT_PRIMARY_GAME_MODULE(FDefaultGameModuleImpl, TapTools, "FurnaceKit");

namespace Tap
{
const FString Base(TEXT("/Game/FurnaceShift/"));
using Values = TArray<TSharedPtr<FJsonValue>>;

static FVector Pos(const Values& A,int32 I=0)
{
    return FVector(A[I+1]->AsNumber(),A[I]->AsNumber(),A[I+2]->AsNumber());
}
static UPackage* Package(const FString& Key)
{
    auto* P=CreatePackage(*(Base+Key));
    P->FullyLoad();
    return P;
}
static bool Save(UObject* A)
{
    FAssetRegistryModule::AssetCreated(A);
    A->MarkPackageDirty();
    UPackage* P=A->GetOutermost();
    const FString File=FPackageName::LongPackageNameToFilename(P->GetName(),FPackageName::GetAssetPackageExtension());
    return UPackage::SavePackage(P,A,RF_Public|RF_Standalone,*File,GError,nullptr,false,true,SAVE_NoError);
}
// Only our original test art is cooked. The optional local theme always
// lives in Saved/Mods, outside the project and outside both ZIP layouts.
static bool GuestSprites()
{
    TArray<uint8> Source;
    if(!FFileHelper::LoadFileToArray(Source,*(FPaths::ProjectDir()/TEXT("Guest.png"))))return false;
    auto& Lib=FModuleManager::LoadModuleChecked<IImageWrapperModule>(TEXT("ImageWrapper"));
    auto Reader=Lib.CreateImageWrapper(EImageFormat::PNG);
    TArray64<uint8> Pixels;
    if(!Reader.IsValid()||!Reader->SetCompressed(Source.GetData(),Source.Num())||
       Reader->GetWidth()!=1536||Reader->GetHeight()!=1024||
       !Reader->GetRaw(ERGBFormat::BGRA,8,Pixels)||Pixels.Num()!=1536*1024*4)return false;
    constexpr int32 Side=512;
    TArray<uint8> Cell;
    Cell.SetNumUninitialized(Side*Side*4);
    for(int32 Frame=0;Frame<6;++Frame)
    {
        for(int32 Row=0;Row<Side;++Row){
            const int32 Pixel=(Frame/3*Side+Row)*1536+Frame%3*Side;
            FMemory::Memcpy(&Cell[Row*Side*4],&Pixels[Pixel*4],Side*4);
        }
        const FString Key=FString::Printf(TEXT("T_Guest_%d"),Frame);
        auto* Sprite=NewObject<UTexture2D>(Package(Key),*Key,RF_Public|RF_Standalone);
        Sprite->Source.Init(Side,Side,1,1,TSF_BGRA8,Cell.GetData());
        Sprite->CompressionSettings=TC_EditorIcon;
        Sprite->LODGroup=TEXTUREGROUP_UI;
        Sprite->MipGenSettings=TMGS_NoMipmaps;
        Sprite->SRGB=true;
        Sprite->NeverStream=true;
        Sprite->AddressX=TA_Clamp;
        Sprite->AddressY=TA_Clamp;
        Sprite->PostEditChange();
        if(!Save(Sprite))return false;
    }
    return true;
}
// Rasterized mod typography. The theme's original cup numerals remain local.
static bool ScoreInk()
{
    TArray<FString> Keys{TEXT("Guest"),TEXT("You"),TEXT("Lloyd"),TEXT("Amber"),TEXT("House"),TEXT("Rule"),TEXT("Redraw"),TEXT("Query")};
    for(int i=0;i<10;++i)Keys.Add(FString::Printf(TEXT("D%d"),i));
    auto& Lib=FModuleManager::LoadModuleChecked<IImageWrapperModule>(TEXT("ImageWrapper"));
    for (const FString& K: Keys)
    {
        TArray<uint8> Source;
        if(!FFileHelper::LoadFileToArray(Source,*(FPaths::ProjectDir()/TEXT("Ink")/(K+TEXT(".png")))))return false;
        auto Reader=Lib.CreateImageWrapper(EImageFormat::PNG);
        TArray64<uint8> Pixels;
        if(!Reader.IsValid()||!Reader->SetCompressed(Source.GetData(),Source.Num())||
           !Reader->GetRaw(ERGBFormat::BGRA,8,Pixels)||!Pixels.Num())return false;
        const FString Key=TEXT("T_Ink_")+K;
        auto* T=NewObject<UTexture2D>(Package(Key),*Key,RF_Public|RF_Standalone);
        T->Source.Init(Reader->GetWidth(),Reader->GetHeight(),1,1,TSF_BGRA8,Pixels.GetData());
        T->CompressionSettings=TC_EditorIcon;
        T->LODGroup=TEXTUREGROUP_UI;
        T->MipGenSettings=TMGS_NoMipmaps;
        T->SRGB=true;
        T->NeverStream=true;
        T->AddressX=TA_Clamp;
        T->AddressY=TA_Clamp;
        T->PostEditChange();
        if(!Save(T))return false;
    }
    return true;
}
static UMaterial* Paint()
{
    auto* M=NewObject<UMaterial>(Package("M_Enamel"),TEXT("M_Enamel"),RF_Public|RF_Standalone);
    M->SetShadingModel(MSM_DefaultLit);
    M->TwoSided=true;
    M->Roughness.UseConstant=true;
    M->Roughness.Constant=.55f;
    M->Metallic.UseConstant=true;
    M->Metallic.Constant=.18f;
    auto* Vertex=NewObject<UMaterialExpressionVertexColor>(M);
    auto* Leds=NewObject<UMaterialExpressionMultiply>(M);
    M->Expressions.Add(Vertex);
    M->Expressions.Add(Leds);
    M->BaseColor.Connect(0,Vertex);
    // Only the three indicator lights have alpha = 1. Everything else
    // receives light and reflections from the real space rig.
    Leds->A.Connect(0,Vertex);
    Leds->B.Connect(4,Vertex);
    M->EmissiveColor.Connect(0,Leds);
    M->PreEditChange(nullptr);
    M->PostEditChange();
    return Save(M)?M:nullptr;
}
// The widget supplies the current render target through SlateUI. Feed it
// directly to the opaque lighting pass, retaining the alpha cutout. The UV
// gradient gives the billboard a gentle rounded normal without bending the art.
static UMaterial* GuestSurface()
{
    auto* M=NewObject<UMaterial>(Package("M_Guest"),TEXT("M_Guest"),RF_Public|RF_Standalone);
    M->SetShadingModel(MSM_DefaultLit);
    M->BlendMode=BLEND_Masked;
    M->OpacityMaskClipValue=.48f;
    M->TwoSided=false;
    M->Roughness.UseConstant=true;
    M->Roughness.Constant=.82f;
    M->Specular.UseConstant=true;
    M->Specular.Constant=.14f;
    M->Metallic.UseConstant=true;
    M->Metallic.Constant=0.f;
    auto* Image=NewObject<UMaterialExpressionTextureSampleParameter2D>(M);
    Image->ParameterName=TEXT("SlateUI");
    Image->Texture=LoadObject<UTexture2D>(nullptr,TEXT("/Engine/EngineResources/WhiteSquareTexture.WhiteSquareTexture"));
    if(!Image->Texture)return nullptr;
    Image->SamplerType=SAMPLERTYPE_Color;
    M->Expressions.Add(Image);
    M->BaseColor.Connect(0,Image);
    M->OpacityMask.Connect(4,Image);
    auto* UV=NewObject<UMaterialExpressionTextureCoordinate>(M);
    auto* Center=NewObject<UMaterialExpressionSubtract>(M);
    auto* Slope=NewObject<UMaterialExpressionMultiply>(M);
    auto* One=NewObject<UMaterialExpressionConstant>(M);
    auto* Vector=NewObject<UMaterialExpressionAppendVector>(M);
    auto* Normal=NewObject<UMaterialExpressionNormalize>(M);
    M->Expressions.Add(UV);
    M->Expressions.Add(Center);
    M->Expressions.Add(Slope);
    M->Expressions.Add(One);
    M->Expressions.Add(Vector);
    M->Expressions.Add(Normal);
    Center->A.Connect(0,UV);
    Center->ConstB=.5f;
    Slope->A.Connect(0,Center);
    Slope->ConstB=.95f;
    One->R=1.f;
    Vector->A.Connect(0,Slope);
    Vector->B.Connect(0,One);
    Normal->VectorInput.Connect(0,Vector);
    M->Normal.Connect(0,Normal);
    M->PreEditChange(nullptr);
    M->PostEditChange();
    return Save(M)?M:nullptr;
}
// The room beyond the counter, other players' screens and the HUD keep their
// native palette. Fade the treatment in world space at the edges of the bar.
static UMaterial* RoseMaterial()
{
    auto* M=NewObject<UMaterial>(Package("M_RoseBar"),TEXT("M_RoseBar"),RF_Public|RF_Standalone);
    M->MaterialDomain=MD_PostProcess;
    M->SetShadingModel(MSM_Unlit);
    M->BlendableLocation=BL_BeforeTonemapping;
    M->BlendablePriority=60;
    // The installed UE 4.27 build does not export this node's static class accessor.
    auto* SceneClass=FindObject<UClass>(nullptr,TEXT("/Script/Engine.MaterialExpressionSceneTexture"));
    if(!SceneClass)return nullptr;
    auto* Source=static_cast<UMaterialExpressionSceneTexture*>(NewObject<UMaterialExpression>(M,SceneClass));
    auto* World=NewObject<UMaterialExpressionWorldPosition>(M);
    auto* Eye=NewObject<UMaterialExpressionCameraPositionWS>(M);
    auto* Shade=NewObject<UMaterialExpressionCustom>(M);
    Source->SceneTextureId=PPI_PostProcessInput0;
    M->Expressions.Add(Source);
    M->Expressions.Add(World);
    M->Expressions.Add(Eye);
    M->Expressions.Add(Shade);
    Shade->Description=TEXT("Abyss Bar pink lighting");
    Shade->OutputType=CMOT_Float3;
    Shade->Inputs.SetNum(3);
    Shade->Inputs[0].InputName=FName("SceneIn");
    Shade->Inputs[0].Input.Connect(0,Source);
    Shade->Inputs[1].InputName=FName("PositionIn");
    Shade->Inputs[1].Input.Connect(0,World);
    Shade->Inputs[2].InputName=FName("EyeIn");
    Shade->Inputs[2].Input.Connect(0,Eye);
    Shade->Code=TEXT(R"SHADER(
float3 c = max(SceneIn.rgb,0.0);
float3 anchor = float3(2312.588,-693.617,-599.519);
// Room coverage follows the camera every rendered frame, even between JS
// samples. The open dance floor and the jukebox are inside. Fade over the
// two approaches; neither the window nor the rest of the rig changes outside.
float3 viewer = EyeIn.xyz - anchor;
float2 edge = max(abs(viewer.xy - float2(0,480)) - float2(335,575),0.0);
float floorEdge = length(viewer.xy-float2(38,829))-492;
float zone = 1-smoothstep(0,245,min(length(edge),max(0.0,floorEdge)));
zone *= 1-smoothstep(116,255,abs(viewer.z-35));
if(zone<=0) return c;
float3 q = PositionIn.xyz-anchor;
float x = q.x, z = q.z, y = -q.y;
float3 ray = normalize(PositionIn.xyz-EyeIn.xyz);
float3 toBar = anchor+float3(0,-45,44)-EyeIn.xyz;
float toward = dot(ray,toBar/max(1.0,length(toBar)));
float mask = smoothstep(0.16,0.71,toward);
mask *= (1-smoothstep(320,580,abs(x))) * (1-smoothstep(400,720,y));
mask *= (1-smoothstep(240,420,abs(z-40))) * smoothstep(-150,-75,y);
// Include the view through the bar window, even when its depth is the sky.
// Project the ray onto the back of the bar to retain the stronger window tint.
float3 atBack = EyeIn.xyz-anchor + ray*((anchor.y-85-EyeIn.y)/min(-0.01,ray.y));
float aperture = (1-smoothstep(238,400,abs(atBack.x)))*(1-smoothstep(138,220,abs(atBack.z-50)));
aperture *= smoothstep(125,275,y)*smoothstep(.12,.56,-ray.y);
mask = max(mask,aperture);

// Protect the ink on the small right-hand counter and on the physical hand.
// Use only the ink mask on translucent widgets to avoid rectangular colour seams.
float board = (1-smoothstep(22,27,abs(x-82))) * (1-smoothstep(23,27,abs(z-34))) * (1-smoothstep(13,20,abs(y-12)));
float3 toTag = EyeIn.xyz-anchor + ray*((anchor.y-EyeIn.y)/min(-0.01,ray.y));
float tagDist = min(abs(toTag.x+75),min(abs(toTag.x+25),abs(toTag.x-25)));
float tags = (1-smoothstep(6.2,8.0,tagDist))*(1-smoothstep(7,9.5,abs(toTag.z-38)));
float peak = max(c.r,max(c.g,c.b));
float white = min(c.g,min(c.r,c.b))-.61*peak;
float ink = smoothstep(.008,.11,white) * smoothstep(.08,.40,peak);
float hand = smoothstep(44,56,-y) * (1-smoothstep(10,28,z));
hand *= 1-smoothstep(280,340,length(viewer));
hand *= (1-smoothstep(115,147,abs(x))) * (1-smoothstep(155,185,-y));
float text = max(board,max(hand,tags*ink));

// Keep some facial colour and the glaze of the mugs. Shift saturated green
// light strands into magenta before bloom, leaving their white-hot centres.
float face = (1-smoothstep(56,74,abs(x+5)))*(1-smoothstep(31,46,abs(y-57)))*smoothstep(-3,8,z)*(1-smoothstep(94,107,z));
float counter = (1-smoothstep(45,81,abs(y))) * (1-smoothstep(15,36,abs(z)));
float energy = dot(c,float3(.29,.57,.14));
float green = max(0.0,c.g-max(c.r,c.b)*.85);
float lamp = smoothstep(.13,.88,energy);
float3 rose = c*float3(.30,.055,.18) + energy*float3(.115,.008,.060);
rose += green*float3(.31,.002,.14);
rose += lamp*energy*float3(.23,.048,.138);
rose = lerp(rose,c*float3(.66,.35,.56)+energy*float3(.07,.012,.057),counter*.76);
rose = lerp(rose,c*float3(.72,.55,.84),face*.95);
rose *= 1.0 - .69*smoothstep(190,475,y) * saturate(mask);
rose = lerp(rose,c*float3(.96,.88,.94),text);
// Keep the same mood when the patron turns away from the counter.
// Preserve the stock sign highlights and a little more midtone in the room.
float3 room = c*float3(.38,.135,.235) + energy*float3(.18,.028,.094)
            + green*float3(.38,.003,.22) + lamp*energy*float3(.23,.076,.16);
float3 inside = lerp(room,rose,saturate(mask));
return lerp(c,inside,zone);
)SHADER");
    M->EmissiveColor.Connect(0,Shade);
    M->PreEditChange(nullptr);
    M->PostEditChange();
    return Save(M)?M:nullptr;
}
static UStaticMesh* Mesh(const FString& Key,const Values& Tris,UMaterial* M)
{
    const FString Name=TEXT("SM_")+Key;
    auto* SM=NewObject<UStaticMesh>(Package(Name),*Name,RF_Public|RF_Standalone);
    SM->InitResources();
    SM->SetLightingGuid();
    FRawMesh Raw;
    for(auto& Elem:Tris)
    {
        const Values& T=Elem->AsArray();
        if(T.Num()!=10)return nullptr;
        const FString Code=T[0]->AsString();
        const bool Indicator=Code.StartsWith(TEXT("!"));
        FColor Color=FLinearColor::FromSRGBColor(FColor::FromHex(Indicator?Code.Mid(1):Code)).ToFColor(false);
        Color.A=Indicator?255:0;
        for(int32 K=0;K<3;K++)
        {
            Raw.WedgeIndices.Add(Raw.VertexPositions.Add(Pos(T,1+K*3)));
            Raw.WedgeColors.Add(Color);
            Raw.WedgeTexCoords[0].Add(FVector2D(K==1?1:0,K==2?1:0));
        }
        Raw.FaceMaterialIndices.Add(0);
        Raw.FaceSmoothingMasks.Add(0);
    }
    auto& Src=SM->AddSourceModel();
    Src.BuildSettings.bGenerateLightmapUVs=false;
    Src.BuildSettings.bRecomputeNormals=true;
    Src.BuildSettings.bRecomputeTangents=true;
    Src.BuildSettings.bUseMikkTSpace=false;
    SM->GetStaticMaterials().Add(FStaticMaterial(M));
    Src.SaveRawMesh(Raw);
    SM->Build(false);
    SM->PostEditChange();
    return Save(SM)?SM:nullptr;
}
static UBlueprint* BP(const FString& Name)
{
    return FKismetEditorUtilities::CreateBlueprint(AActor::StaticClass(),Package(Name),*Name,
        BPTYPE_Normal,UBlueprint::StaticClass(),UBlueprintGeneratedClass::StaticClass());
}
static bool Finalize(UBlueprint* B)
{
    FBlueprintEditorUtils::MarkBlueprintAsStructurallyModified(B);
    FKismetEditorUtilities::CompileBlueprint(B);
    return B->Status!=BS_Error && B->GeneratedClass && Save(B);
}
// UE4SSL can pass class objects to a Blueprint. Let UE convert the two
// native classes into soft references on our transient, alcohol-free recipe.
static bool Recipe(UBlueprint* B)
{
    FEdGraphPinType Kind;
    Kind.PinSubCategoryObject=UObject::StaticClass();
    Kind.PinCategory=UEdGraphSchema_K2::PC_Object;
    if(!FBlueprintEditorUtils::AddMemberVariable(B,TEXT("ShiftRecipe"),Kind))return false;
    Kind.PinCategory=UEdGraphSchema_K2::PC_Class;
    if(!FBlueprintEditorUtils::AddMemberVariable(B,TEXT("GlassClass"),Kind) ||
       !FBlueprintEditorUtils::AddMemberVariable(B,TEXT("HeldClass"),Kind))return false;
    auto* Graph=FBlueprintEditorUtils::FindEventGraph(B);
    if(!Graph)
    {
        Graph=FBlueprintEditorUtils::CreateNewGraph(B,UEdGraphSchema_K2::GN_EventGraph,
            UEdGraph::StaticClass(),UEdGraphSchema_K2::StaticClass());
        FBlueprintEditorUtils::AddUbergraphPage(B,Graph);
    }
    if(!Graph)return false;
    FBlueprintEditorUtils::MarkBlueprintAsStructurallyModified(B);
    FGraphNodeCreator<UK2Node_CustomEvent> Maker(*Graph);
    auto* Event=Maker.CreateNode(false);
    Event->CustomFunctionName=TEXT("InitShiftRecipe");
    Event->NodePosY=1024;
    Maker.Finalize();
    auto* Exec=Event->FindPin(UEdGraphSchema_K2::PN_Then);
    const auto Var=[&](FName Name,int X,int Y)
    {
        FGraphNodeCreator<UK2Node_VariableGet> Getter(*Graph);
        auto* Node=Getter.CreateNode(false);
        Node->VariableReference.SetSelfMember(Name);
        Node->NodePosX=X;Node->NodePosY=Y;
        Getter.Finalize();
        return Node->FindPin(Name,EGPD_Output);
    };
    const auto Call=[&](FName Func,int X,int Y)
    {
        FGraphNodeCreator<UK2Node_CallFunction> Caller(*Graph);
        auto* Node=Caller.CreateNode(false);
        Node->SetFromFunction(UKismetSystemLibrary::StaticClass()->FindFunctionByName(Func));
        Node->NodePosX=X;Node->NodePosY=Y;
        Caller.Finalize();
        return Node;
    };
    const auto Link=[Graph](UEdGraphPin* A,UEdGraphPin* D)
    {
        return A && D && Graph->GetSchema()->TryCreateConnection(A,D);
    };
    for(int I=0;I<2;++I)
    {
        const int X=320+I*750;
        auto* Conv=Call(TEXT("Conv_ClassToSoftClassReference"),X+20,1380);
        auto* Set=Call(TEXT("SetSoftClassPropertyByName"),X+380,1024);
        auto* Name=Set->FindPin(TEXT("PropertyName"));
        if(!Name)return false;
        Name->DefaultValue=I?TEXT("DrinkableItemClass"):TEXT("DrinkableActorClass");
        if(!Link(Exec,Set->FindPin(UEdGraphSchema_K2::PN_Execute)) ||
           !Link(Var(TEXT("ShiftRecipe"),X,1210),Set->FindPin(TEXT("Object"))) ||
           !Link(Var(I?TEXT("HeldClass"):TEXT("GlassClass"),X-180,1370),Conv->FindPin(TEXT("Class"))) ||
           !Link(Conv->GetReturnValuePin(),Set->FindPin(TEXT("Value"))))return false;
        Exec=Set->FindPin(UEdGraphSchema_K2::PN_Then);
    }
    return true;
}
// Editor-only type information for an existing game actor. The JS bridge
// sees MusicList as null placeholders, so NEVER round-trip it through JS.
// Only this actor's MusicList soft-reference array is needed to compile.
// The stand-in is outside /Game/FurnaceShift and never goes into the pak.
static UClass* MusicListOwner()
{
    const FString Path(TEXT("/Game/Art/Environments/ShipTesting/BP_JukeBox"));
    const FString File=FPackageName::LongPackageNameToFilename(Path,FPackageName::GetAssetPackageExtension());
    if(FPaths::FileExists(File))
        return LoadObject<UClass>(nullptr,*(Path+TEXT(".BP_JukeBox_C")));
    UPackage* P=CreatePackage(*Path);
    P->FullyLoad();
    auto* Def=FKismetEditorUtilities::CreateBlueprint(AActor::StaticClass(),P,TEXT("BP_JukeBox"),
        BPTYPE_Normal,UBlueprint::StaticClass(),UBlueprintGeneratedClass::StaticClass());
    FEdGraphPinType List;
    List.PinCategory=UEdGraphSchema_K2::PC_SoftObject;
    List.PinSubCategoryObject=USoundBase::StaticClass();
    List.ContainerType=EPinContainerType::Array;
    if(!Def || !FBlueprintEditorUtils::AddMemberVariable(Def,TEXT("MusicList"),List) || !Finalize(Def))return nullptr;
    return Def->GeneratedClass;
}
static bool Playlist(UBlueprint* B)
{
    auto* Owner=MusicListOwner();
    auto* Music=Owner?FindFProperty<FArrayProperty>(Owner,TEXT("MusicList")):nullptr;
    auto* Song=Music?CastField<FSoftObjectProperty>(Music->Inner):nullptr;
    if(!Song || Song->PropertyClass!=USoundBase::StaticClass())return false;
    FEdGraphPinType Kind;
    Kind.PinCategory=UEdGraphSchema_K2::PC_Object;
    Kind.PinSubCategoryObject=Owner;
    if(!FBlueprintEditorUtils::AddMemberVariable(B,TEXT("ShiftJukebox"),Kind))return false;
    Kind.PinSubCategoryObject=USoundBase::StaticClass();
    if(!FBlueprintEditorUtils::AddMemberVariable(B,TEXT("ShiftTrack"),Kind))return false;
    FBlueprintEditorUtils::MarkBlueprintAsStructurallyModified(B);
    auto* Graph=FBlueprintEditorUtils::FindEventGraph(B);
    if(!Graph)return false;
    const auto Link=[Graph](UEdGraphPin* A,UEdGraphPin* D)
    {
        if(A && D && Graph->GetSchema()->TryCreateConnection(A,D))return true;
        UE_LOG(LogTemp,Error,TEXT("Playlist pin failed: %s -> %s"),
            A?*A->PinName.ToString():TEXT("null"),D?*D->PinName.ToString():TEXT("null"));
        return false;
    };
    const auto Var=[Graph](FName Name,UClass* External,int X,int Y)
    {
        FGraphNodeCreator<UK2Node_VariableGet> Getter(*Graph);
        auto* Node=Getter.CreateNode(false);
        if(External)Node->VariableReference.SetExternalMember(Name,External);
        else Node->VariableReference.SetSelfMember(Name);
        Node->NodePosX=X;Node->NodePosY=Y;
        Getter.Finalize();
        return Node;
    };
    for(int I=0;I<2;++I)
    {
        const int Y=1900+I*650;
        FGraphNodeCreator<UK2Node_CustomEvent> Maker(*Graph);
        auto* Event=Maker.CreateNode(false);
        Event->CustomFunctionName=I?TEXT("RemoveShiftTrack"):TEXT("AddShiftTrack");
        Event->NodePosY=Y;
        Maker.Finalize();
        FGraphNodeCreator<UK2Node_CallArrayFunction> Arr(*Graph);
        auto* Op=Arr.CreateNode(false);
        Op->SetFromFunction(UKismetArrayLibrary::StaticClass()->FindFunctionByName(
            I?TEXT("Array_RemoveItem"):TEXT("Array_AddUnique")));
        Op->NodePosX=780;Op->NodePosY=Y;
        Arr.Finalize();
        auto* Box=Var(TEXT("ShiftJukebox"),nullptr,0,Y+165);
        auto* List=Var(TEXT("MusicList"),Owner,320,Y+165);
        auto* Wave=Var(TEXT("ShiftTrack"),nullptr,0,Y+340);
        FGraphNodeCreator<UK2Node_ConvertAsset> Conv(*Graph);
        auto* Soft=Conv.CreateNode(false);
        Soft->NodePosX=320;Soft->NodePosY=Y+340;
        Conv.Finalize();
        UEdGraphPin* In=nullptr;
        UEdGraphPin* Out=nullptr;
        for(auto* Pin:Soft->Pins)
        {
            if(Pin->Direction==EGPD_Input)In=Pin;
            else Out=Pin;
        }
        if(!Link(Event->FindPin(UEdGraphSchema_K2::PN_Then),Op->FindPin(UEdGraphSchema_K2::PN_Execute)) ||
           !Link(Box->FindPin(TEXT("ShiftJukebox")),List->FindPin(UEdGraphSchema_K2::PN_Self)) ||
           !Link(List->FindPin(TEXT("MusicList")),Op->FindPin(TEXT("TargetArray"))) ||
           !Link(Wave->FindPin(TEXT("ShiftTrack")),In) ||
           !Link(Out,Op->FindPin(I?TEXT("Item"):TEXT("NewItem"))))return false;
    }
    return true;
}
// The jukebox owns one active sound. Its three private waves share a render
// clock, so a change in drunkenness needs only a gain ramp, never a seek.
// Centimetres. The loadout camera is about 250 m away from the bar.
// Keep the original gain up to the terminal and carry the same filtered
// voice through the preview instead of virtualizing it or restarting it.
constexpr float RadioRange = 40000.f;
constexpr float TerminalRange = 3000.f;
constexpr float TerminalGain = 1.f - TerminalRange / 9500.f;

static bool Music()
{
    // Mono speech and clinks come from the bartender, independent of the
    // rig jukebox and its existing Music_JukeBox attenuation.
    auto Attenuation=[](const FString& Name, float Radius, float Falloff, bool bRadio=false)
    {
        auto* Sound=NewObject<USoundAttenuation>(Package(Name),*Name,RF_Public|RF_Standalone);
        auto& A=Sound->Attenuation;
        A.bAttenuate=true;
        A.bSpatialize=true;
        A.bEnableOcclusion=false;
        A.AttenuationShapeExtents=FVector(Radius,0.f,0.f);
        A.FalloffDistance=Falloff;
        A.OmniRadius=78.f;
        // One continuous voice. Filter the existing mono source at the
        // listener, including when they walk out during a sentence.
        if(bRadio)
        {
            A.DistanceAlgorithm=EAttenuationDistanceModel::Custom;
            FRichCurve& Gain=A.CustomAttenuationCurve.EditorCurveData;
            Gain.AddKey(0.f,1.f);
            Gain.AddKey(TerminalRange/Falloff,TerminalGain);
            Gain.AddKey(30000.f/Falloff,TerminalGain);
            Gain.AddKey(1.f,0.f);
            A.bAttenuateWithLPF=true;
            A.bEnableLogFrequencyScaling=false;
            A.LPFRadiusMin=325.f;
            A.LPFRadiusMax=510.f;
            A.HPFFrequencyAtMin=20.f;
            A.HPFFrequencyAtMax=380.f;
            A.LPFFrequencyAtMin=20000.f;
            A.LPFFrequencyAtMax=3400.f;
        }
        return Save(Sound);
    };
    // Let glass sounds fall away naturally. Speech stays audible across the rig.
    if(!Attenuation(TEXT("ATT_Counter"),210.f,510.f) ||
       !Attenuation(TEXT("ATT_Floor"),0.f,RadioRange,true))return false;
    const FString Key(TEXT("SC_ShiftMix"));
    auto* Cue=NewObject<USoundCue>(Package(Key),*Key,RF_Public|RF_Standalone);
    Cue->VirtualizationMode=EVirtualizationMode::PlayWhenSilent;
    Cue->VolumeMultiplier=1.f;
    if(!Cue->GetGraph())Cue->CreateGraph();
    auto* Mix=Cue->ConstructSoundNode<USoundNodeMixer>();
    Cue->FirstNode=Mix;
    TArray<USoundNode*> Tracks;
    for(int32 N : {1,2,4})
    {
        auto* Level=Cue->ConstructSoundNode<USoundNodeModulatorContinuous>();
        auto* Wave=Cue->ConstructSoundNode<USoundNodeWaveParam>();
        Level->VolumeModulationParams.ParameterName=*FString::Printf(TEXT("FSGain%d"),N);
        Level->VolumeModulationParams.Default=N==1?1.f:0.0001f;
        Wave->WaveParameterName=*FString::Printf(TEXT("FSWave%d"),N);
        Level->ChildNodes={Wave};
        Tracks.Add(Level);
    }
    Mix->SetChildNodes(Tracks);
    Mix->InputVolume.Init(1.f,3);
    for(auto* Node:Cue->AllNodes)
    {
        auto* Graph=Node->GetGraphNode();
        if(!Graph)return false;
        int32 Pins=0;
        for(auto* Pin:Graph->Pins)if(Pin->Direction==EGPD_Input)++Pins;
        if(Pins>Node->ChildNodes.Num())return false;
        for(int32 I=Pins;I<Node->ChildNodes.Num();++I)
            Cue->GetSoundCueAudioEditor()->CreateInputPin(Graph);
    }
    Cue->LinkGraphNodesFromSoundNodes();
    return Save(Cue);
}

static bool Build(const TSharedPtr<FJsonObject>& Input)
{
    if(!GuestSprites() || !ScoreInk() || !Music())return false;
    auto* M=Paint();
    auto* Portrait=GuestSurface();
    auto* Rose=RoseMaterial();
    if(!M || !Portrait || !Rose)return false;
    TMap<FString,UStaticMesh*> Meshes;
    for(auto& Entry:Input->GetObjectField("models")->Values)
    {
        auto* SM=Mesh(Entry.Key,Entry.Value->AsArray(),M);
        if(!SM)return false;
        Meshes.Add(Entry.Key,SM);
    }
    auto* B=BP("BP_BarScore");
    auto* S=B->SimpleConstructionScript;
    auto* Root=S->CreateNode(USceneComponent::StaticClass(),TEXT("TableOrigin"));
    S->AddNode(Root);
    const auto Child=[S,Root](UClass* Class,const FString& Name,const FVector& P)
    {
        auto* Node=S->CreateNode(Class,FName(*Name));
        Root->AddChildNode(Node);
        auto* C=CastChecked<USceneComponent>(Node->ComponentTemplate);
        C->SetMobility(EComponentMobility::Movable);
        C->SetRelativeLocation(P);
        return C;
    };
    auto* Mood=CastChecked<UPostProcessComponent>(Child(UPostProcessComponent::StaticClass(),TEXT("RoseBar"),FVector::ZeroVector));
    Mood->Priority=80.f;
    Mood->bEnabled=true;
    Mood->bUnbound=true;
    Mood->BlendWeight=1.f;
    Mood->Settings.WeightedBlendables.Array.Add(FWeightedBlendable(1.f,Rose));
    Mood->SetVisibility(false);
    const auto Lamp=[&Child](const FString& Name,float X,float Y,float Z,float Power,float Radius,FLinearColor Colour)
    {
        auto* L=CastChecked<UPointLightComponent>(Child(UPointLightComponent::StaticClass(),Name,FVector(Y,X,Z)));
        L->CastShadows=false;
        L->IntensityUnits=ELightUnits::Lumens;
        L->Intensity=Power;
        L->AttenuationRadius=Radius;
        L->SourceRadius=6.f;
        L->LightColor=Colour.ToFColor(true);
        L->SetVisibility(false);
    };
    Lamp(TEXT("RoseLeft"),-86,107,79,540,188,FLinearColor(1.f,.012f,.18f));
    Lamp(TEXT("RoseRight"),78,115,61,605,200,FLinearColor(1.f,.018f,.40f));
    Lamp(TEXT("RoseSoft"),-24,-31,78,22,170,FLinearColor(1.f,.18f,.46f));
    Lamp(TEXT("RoseCounter"),-15,-39,31,5,113,FLinearColor(1.f,.16f,.52f));
    TMap<FString,USCS_Node*> HandNodes;
    for(auto& Obj:Input->GetArrayField("objects"))
    {
        const auto& T=Obj->AsArray();
        FString Name=T[0]->AsString();
        auto* C=CastChecked<UStaticMeshComponent>(Child(UStaticMeshComponent::StaticClass(),Name,Pos(T,2)));
        C->SetStaticMesh(Meshes.FindChecked(T[1]->AsString()));
        C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        C->SetGenerateOverlapEvents(false);
        C->SetCastShadow(true);
        if(Name.StartsWith("Card"))
        {
            C->SetRelativeRotation(FRotator(-30,0,0));
            HandNodes.Add(Name,S->FindSCSNode(FName(*Name)));
            C->SetVisibility(false);
        }
        else
        {
            C->SetRelativeScale3D(FVector(1.f));
            C->SetRelativeRotation(FRotator(0,24,0));
        }
    }
    for(auto& Entry:Input->GetObjectField("screens")->Values)
    {
        const auto& T=Entry.Value->AsArray();
        const bool IsCard=Entry.Key.StartsWith(TEXT("CardFace"));
        auto* Node=S->CreateNode(UWidgetComponent::StaticClass(),FName(*Entry.Key));
        USCS_Node* Parent=IsCard?HandNodes.FindChecked(TEXT("Card")+Entry.Key.Right(1)):Root;
        if(!Parent)return false;
        Parent->AddChildNode(Node);
        auto* C=CastChecked<UWidgetComponent>(Node->ComponentTemplate);
        C->SetMobility(EComponentMobility::Movable);
        C->SetRelativeLocation(Pos(T));
        C->SetCollisionEnabled(ECollisionEnabled::NoCollision);
        C->SetGenerateOverlapEvents(false);
        C->SetCastShadow(false);
        C->SetDrawSize(FVector2D(T[3]->AsNumber()*20,T[4]->AsNumber()*20));
        C->SetRelativeScale3D(FVector(.05f));
        C->SetWidgetSpace(EWidgetSpace::World);
        C->SetTwoSided(false);
        C->SetBlendMode(EWidgetBlendMode::Transparent);
        if(Entry.Key==TEXT("Shout"))
        {
            C->SetWidgetSpace(EWidgetSpace::Screen);
            C->SetPivot(FVector2D(.5f,1.f));
            C->SetRelativeScale3D(FVector(1.f));
            C->SetDrawAtDesiredSize(true);
            C->SetVisibility(false);
        }
        else if(Entry.Key==TEXT("Guest"))
        {
            C->SetRelativeRotation(FRotator(0,180,0));
            C->SetRelativeScale3D(FVector(.162f));
            C->SetBlendMode(EWidgetBlendMode::Masked);
            C->SetCastShadow(true);
            C->SetMaterial(0,Portrait);
            C->SetVisibility(false);
        }
        else if(IsCard)
        {
            C->SetRelativeRotation(FRotator(0,180,0));
            // Opaque depth keeps rear artwork behind the card above it.
            C->SetBlendMode(EWidgetBlendMode::Masked);
            C->SetVisibility(false);
        }
        else if(Entry.Key==TEXT("Tip") || Entry.Key==TEXT("DuelMenu"))
        {
            C->SetRelativeRotation(FRotator(30,180,0));
            C->SetBlendMode(EWidgetBlendMode::Masked);
            C->SetVisibility(false);
        }
        else if(Entry.Key.StartsWith("Tag"))
        {
            C->SetRelativeRotation(FRotator(9,180,0));
            C->SetVisibility(false);
        }
        else
        {
            C->SetRelativeRotation(FRotator(0,204,0));
            C->SetRelativeScale3D(FVector(.05f));
        }
    }
    if(!Recipe(B)||!Playlist(B)||!Finalize(B))return false;
    // Level entry holds a class reference only. The JS entry creates the score display by the existing bar.
    auto* Entry=BP("InitSpacerig");
    FEdGraphPinType Kind;
    Kind.PinCategory=UEdGraphSchema_K2::PC_Object;
    Kind.PinSubCategoryObject=B->GeneratedClass.Get();
    if(!FBlueprintEditorUtils::AddMemberVariable(Entry,TEXT("ShiftReference"),Kind))return false;
    return Finalize(Entry);
}
static bool Check(const FString& Dir)
{
    // Editor and cooked-game shaders use different serialized layouts. In the editor
    // smoke test use the source material while loading all cooked actors and meshes.
    auto* Material=LoadObject<UMaterial>(nullptr,*(Base+TEXT("M_Enamel.M_Enamel")));
    if(!Material || !Material->GetShadingModels().HasShadingModel(MSM_DefaultLit) ||
       !Material->BaseColor.IsConnected() || !Material->EmissiveColor.IsConnected())return false;
    auto* Portrait=LoadObject<UMaterial>(nullptr,*(Base+TEXT("M_Guest.M_Guest")));
    if(!Portrait || !Portrait->GetShadingModels().HasShadingModel(MSM_DefaultLit) ||
       Portrait->BlendMode!=BLEND_Masked || !Portrait->BaseColor.IsConnected() ||
       !Portrait->OpacityMask.IsConnected() || !Portrait->Normal.IsConnected() ||
       Portrait->EmissiveColor.IsConnected())return false;
    auto* Rose=LoadObject<UMaterial>(nullptr,*(Base+TEXT("M_RoseBar.M_RoseBar")));
    if(!Rose || Rose->MaterialDomain!=MD_PostProcess || !Rose->EmissiveColor.IsConnected())return false;
    GAllowUnversionedContentInEditor=1;
    GAllowCookedDataInEditorBuilds=1;
    FPackageName::RegisterMountPoint(Base,FPaths::ConvertRelativePathToFull(Dir)/TEXT(""));
    auto* Counter=LoadObject<USoundAttenuation>(nullptr,*(Base+TEXT("ATT_Counter.ATT_Counter")));
    if(!Counter || !Counter->Attenuation.bSpatialize || !Counter->Attenuation.bAttenuate ||
       Counter->Attenuation.AttenuationShapeExtents.X!=210.f || Counter->Attenuation.FalloffDistance!=510.f)return false;
    UE_LOG(LogTemp,Display,TEXT("Clinks checked: spatial, 210 cm radius, 510 cm falloff"));
    auto* Floor=LoadObject<USoundAttenuation>(nullptr,*(Base+TEXT("ATT_Floor.ATT_Floor")));
    if(!Floor || !Floor->Attenuation.bSpatialize || !Floor->Attenuation.bAttenuate ||
       Floor->Attenuation.AttenuationShapeExtents.X!=0.f || Floor->Attenuation.FalloffDistance!=RadioRange ||
       Floor->Attenuation.DistanceAlgorithm!=EAttenuationDistanceModel::Custom ||
       !Floor->Attenuation.bAttenuateWithLPF || Floor->Attenuation.LPFRadiusMin!=325.f ||
       Floor->Attenuation.LPFRadiusMax!=510.f || Floor->Attenuation.HPFFrequencyAtMax!=380.f ||
       Floor->Attenuation.LPFFrequencyAtMax!=3400.f)return false;
    UE_LOG(LogTemp,Display,TEXT("Floor checked: spatial speech, 325-510 cm crossfade to 380-3400 Hz radio"));
    for(float Distance : {0.f,210.f,425.f,510.f,1200.f,2920.f,3000.f,24900.f,30000.f})
    {
        const float Gain=Floor->Attenuation.Evaluate(FTransform::Identity,FVector(Distance,0.f,0.f));
        const float Expected=FMath::Max(TerminalGain,1.f-Distance/9500.f);
        if(!FMath::IsNearlyEqual(Gain,Expected,0.001f))
        {
            UE_LOG(LogTemp,Error,TEXT("Radio at %.0f cm: expected %.4f, got %.4f"),Distance,Expected,Gain);
            return false;
        }
    }
    UE_LOG(LogTemp,Display,TEXT("Radio checked: continuous gain through the equipment preview"));
    auto* Cue=LoadObject<USoundCue>(nullptr,*(Base+TEXT("SC_ShiftMix.SC_ShiftMix")));
    auto* Mixer=Cue?Cast<USoundNodeMixer>(Cue->FirstNode):nullptr;
    if(!Mixer || Mixer->ChildNodes.Num()!=3 || Mixer->InputVolume.Num()!=3)return false;
    for(int32 I=0;I<3;++I)
    {
        auto* Level=Cast<USoundNodeModulatorContinuous>(Mixer->ChildNodes[I]);
        if(!Level || Level->ChildNodes.Num()!=1)return false;
        auto* Track=Cast<USoundNodeWaveParam>(Level->ChildNodes[0]);
        if(!Track || Track->WaveParameterName.ToString()!=FString::Printf(TEXT("FSWave%d"),1<<I) ||
           Level->VolumeModulationParams.ParameterName.ToString()!=FString::Printf(TEXT("FSGain%d"),1<<I))return false;
    }
    UE_LOG(LogTemp,Display,TEXT("Music checked: 3 synchronized wave inputs, 3 independent gains"));
    auto* Entry=LoadObject<UClass>(nullptr,*(Base+TEXT("InitSpacerig.InitSpacerig_C")));
    if(!Entry || !Entry->GetOutermost()->HasAnyPackageFlags(PKG_Cooked|PKG_FilterEditorOnly))return false;
    auto* Ref=FindFProperty<FObjectProperty>(Entry,TEXT("ShiftReference"));
    if(!Ref || !Ref->PropertyClass || Ref->PropertyClass->GetName()!=TEXT("BP_BarScore_C"))return false;
    FEditorScriptExecutionGuard Execution;
    auto* W=UWorld::CreateWorld(EWorldType::Game,false);
    auto* A=W->SpawnActor<AActor>(Ref->PropertyClass);
    if(!A || !A->FindFunction(TEXT("InitShiftRecipe")))return false;
    auto* Target=FindFProperty<FObjectProperty>(A->GetClass(),TEXT("ShiftJukebox"));
    auto* Track=FindFProperty<FObjectProperty>(A->GetClass(),TEXT("ShiftTrack"));
    auto* Add=A->FindFunction(TEXT("AddShiftTrack"));
    auto* Remove=A->FindFunction(TEXT("RemoveShiftTrack"));
    if(!Target || !Track || !Add || !Remove)return false;
    auto* TestBox=W->SpawnActor<AActor>(Target->PropertyClass);
    auto* List=FindFProperty<FArrayProperty>(Target->PropertyClass,TEXT("MusicList"));
    if(!List || !TestBox)return false;
    auto* Inner=CastField<FSoftObjectProperty>(List->Inner);
    if(!Inner || Inner->PropertyClass!=USoundBase::StaticClass())return false;
    FScriptArrayHelper Entries(List,List->ContainerPtrToValuePtr<void>(TestBox));
    // Preserve an unrelated soft path that isn't loaded or present on disk.
    const FSoftObjectPtr Other(FSoftObjectPath(TEXT("/Game/QA/Untouched.Untouched")));
    Inner->SetPropertyValue(Entries.GetRawPtr(Entries.AddValue()),Other);
    Target->SetObjectPropertyValue_InContainer(A,TestBox);
    Track->SetObjectPropertyValue_InContainer(A,Cue);
    A->ProcessEvent(Add,nullptr);
    A->ProcessEvent(Add,nullptr);
    if(Entries.Num()!=2 || Inner->GetPropertyValue(Entries.GetRawPtr(1)).Get()!=Cue)return false;
    A->ProcessEvent(Remove,nullptr);
    A->ProcessEvent(Remove,nullptr);
    if(Entries.Num()!=1 || Inner->GetPropertyValue(Entries.GetRawPtr(0))!=Other)return false;
    UE_LOG(LogTemp,Display,TEXT("Playlist checked: soft references, unique addition, original order preserved"));
    int32 MeshCount=0,Widgets=0,Cards=0,Lamps=0,Grades=0,Faces=0,Tips=0,Menus=0,Tills=0,Shouts=0;
    for(auto* C:A->GetComponents())
    {
        UE_LOG(LogTemp, Display, TEXT("Tap component %s %s"),*C->GetName(),*C->GetClass()->GetName());
        if(auto* Mood=Cast<UPostProcessComponent>(C))
        {
            if(Mood->IsVisible() || Mood->Settings.WeightedBlendables.Array.Num()!=1 ||
               Mood->Settings.WeightedBlendables.Array[0].Object!=Rose)return false;
            Grades++;
        }
        if(auto* Lamp=Cast<UPointLightComponent>(C))
        {
            if(Lamp->IsVisible() || Lamp->CastShadows || Lamp->Intensity<=0)return false;
            Lamps++;
        }
        if(auto* Mesh=Cast<UStaticMeshComponent>(C))
        {
            if(!Mesh->CastShadow || !Mesh->GetStaticMesh() || !Mesh->GetMaterial(0) || Mesh->GetCollisionEnabled()!=ECollisionEnabled::NoCollision)return false;
            if(Mesh->GetName().StartsWith("Card"))
            {
                if(Mesh->IsVisible())return false;
                Cards++;
            }
            if(Mesh->GetName()==TEXT("Till") && Mesh->IsVisible())Tills++;
            MeshCount++;
        }
        if(auto* Display=Cast<UWidgetComponent>(C))
        {
            if(Display->GetDrawSize().X < 100 || Display->GetCollisionEnabled()!=ECollisionEnabled::NoCollision)return false;
            if(Display->GetName()==TEXT("Shout"))
            {
                if(Display->IsVisible() || Display->GetWidgetSpace()!=EWidgetSpace::Screen ||
                   !Display->GetDrawAtDesiredSize())return false;
                Shouts++;
            }
            if(Display->GetName()==TEXT("Guest"))
            {
                if(Display->IsVisible() || !Display->CastShadow || !Display->GetMaterial(0) ||
                   Display->GetMaterial(0)->GetMaterial()!=Portrait)return false;
                UE_LOG(LogTemp,Display,TEXT("Guest checked: DefaultLit, masked, normals, no emission"));
            }
            if(Display->GetName().StartsWith(TEXT("CardFace")))
            {
                const auto* Parent=Display->GetAttachParent();
                if(Display->IsVisible() || !Parent || Parent->GetName()!=TEXT("Card")+Display->GetName().Right(1) ||
                    Display->GetDrawSize()!=FVector2D(320,566) || Display->GetBlendMode()!=EWidgetBlendMode::Masked)return false;
                Faces++;
            }
            if(Display->GetName()==TEXT("Tip"))
            {
                if(Display->IsVisible() || Display->GetDrawSize()!=FVector2D(720,252))return false;
                Tips++;
            }
            if(Display->GetName()==TEXT("DuelMenu"))
            {
                if(Display->IsVisible() || Display->GetDrawSize()!=FVector2D(1880,820))return false;
                Menus++;
            }
            Widgets++;
        }
    }
    UE_LOG(LogTemp,Display,TEXT("Table checked: %d meshes, %d widgets, %d cards"),MeshCount,Widgets,Cards);
    UE_LOG(LogTemp,Display,TEXT("Lighting checked: %d lamps, %d local grade, all off"),Lamps,Grades);
    UE_LOG(LogTemp,Display,TEXT("Hand checked: %d attached faces, %d hidden tip"),Faces,Tips);
    W->DestroyWorld(false);
    return MeshCount==8 && Widgets==14 && Tills==1 && Shouts==1 && Menus==1 && Cards==6 && Faces==6 && Tips==1 && Lamps==4 && Grades==1;
}
}
UTapForgeCommandlet::UTapForgeCommandlet()
{
    IsServer=false;IsClient=false;IsEditor=true;LogToConsole=true;
}
int32 UTapForgeCommandlet::Main(const FString& Params)
{
    FString Cooked;
    if(FParse::Value(*Params,TEXT("CookedDir="),Cooked))return Tap::Check(Cooked)?0:4;
    FString Raw;
    TSharedPtr<FJsonObject> In;
    if(!FFileHelper::LoadFileToString(Raw,*(FPaths::ProjectDir()/TEXT("models.json")))||
       !FJsonSerializer::Deserialize(TJsonReaderFactory<>::Create(Raw),In))return 1;
    return Tap::Build(In)?0:2;
}
