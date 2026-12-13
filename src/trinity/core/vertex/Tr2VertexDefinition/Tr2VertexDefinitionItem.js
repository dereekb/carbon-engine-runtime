import { type, meta } from "#schema";
// Source: trinity/trinityal/Tr2VertexDefinition.h:14-207 (the definition and its items)
//   trinity/trinityal/Tr2VertexDefinition.cpp:25-42 (item and definition equality)
//
// This class is the definition and NOTHING ELSE: items, the per-stream offset
// ledger, Add/Find/empty, and its own equality. The intern table lives on
// Tr2EffectStateManager (Carbon s_vertexLayoutMap) and the shader-input match
// lives in the vertex-layout AL (trinityal/vertexLayoutMatch.js).

import { Tr2VertexUsageCode } from "../usageCode.js";

/**
 * One vertex element (Carbon Tr2VertexDefinition::Item, h:123-141).
 *
 * The usage is Carbon's numeric UsageCode (h:128), which is what the AL's
 * binding-plan matcher compares against a shader input's usage. The data type
 * stays a name ("FLOAT32_4"); the byte arithmetic derives from it.
 */
export class Tr2VertexDefinitionItem
{
    /** m_usage (UsageCode) @carbon */
    usage = Tr2VertexUsageCode.POSITION;

    /** m_usageIndex (unsigned) @carbon */
    usageIndex = 0;

    /** m_dataType (DataType, h:130), held as the data type name ("FLOAT32_4"); the byte sizes derive from it. @carbon */
    type = "FLOAT32_1";

    /** m_offset (unsigned) @carbon */
    offset = 0;

    /** m_stream (unsigned) @carbon */
    stream = 0;

    /** m_instanceStepRate (unsigned) @carbon */
    instanceStepRate = 0;
}



meta.decorateField(Tr2VertexDefinitionItem, "usage", type.int32);
meta.decorateField(Tr2VertexDefinitionItem, "usageIndex", type.uint32);
meta.decorateField(Tr2VertexDefinitionItem, "offset", type.uint32);
meta.decorateField(Tr2VertexDefinitionItem, "stream", type.uint32);
meta.decorateField(Tr2VertexDefinitionItem, "instanceStepRate", type.uint32);
meta.decorateField(Tr2VertexDefinitionItem, "type", type.string);
meta.define(Tr2VertexDefinitionItem, { name: "Tr2VertexDefinitionItem", carbon: "Tr2VertexDefinition::Item" });
