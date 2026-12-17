#pragma once
#include "CoreMinimal.h"
#include "Commandlets/Commandlet.h"
#include "TapForgeCommandlet.generated.h"

UCLASS()
class UTapForgeCommandlet : public UCommandlet {
    GENERATED_BODY()
public:
    UTapForgeCommandlet();
    virtual int32 Main(const FString& Params) override;
};
