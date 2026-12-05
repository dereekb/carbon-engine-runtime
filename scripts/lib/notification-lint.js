/** Returns a literal member name, including computed string spelling. */
function memberName(node)
{
    if (!node.computed && node.property.type === "Identifier") return node.property.name;
    if (node.computed && node.property.type === "StringLiteral") return node.property.value;
    return null;
}

/** Returns the qualified identifier used by an explicit base delegation. */
function qualifiedName(node)
{
    if (node.type === "Identifier") return node.name;
    if (node.type !== "MemberExpression") return null;
    const owner = qualifiedName(node.object);
    const name = memberName(node);
    return owner !== null && name !== null ? `${owner}.${name}` : null;
}

/** Whether the argument forwards the corresponding declared parameter unchanged. */
function forwardsParameter(parameter, argument)
{
    if (parameter.type === "Identifier")
    {
        return argument.type === "Identifier" && argument.name === parameter.name;
    }
    return parameter.type === "RestElement"
        && parameter.argument.type === "Identifier"
        && argument.type === "SpreadElement"
        && argument.argument.type === "Identifier"
        && argument.argument.name === parameter.argument.name;
}

/** Recognizes the single-return public wrapper used for explicit secondary-root delegation. */
function isPublicDelegation(member)
{
    if (member.node.type !== "MemberExpression" || member.node.object.type !== "MemberExpression") return false;
    const method = member.findParent(parent => parent.isClassMethod());
    if (!method) return false;
    const node = method.node;
    const name = node.computed ? node.key.value : node.key.name;
    if (name !== "OnModified" || node.kind !== "method" || node.static || node.async || node.generator) return false;
    if (node.body.body.length !== 1 || node.body.body[0].type !== "ReturnStatement") return false;

    const call = node.body.body[0].argument;
    if (call?.type !== "CallExpression" || call.callee.type !== "MemberExpression") return false;
    if (memberName(call.callee) !== "call" || call.callee.object !== member.node) return false;
    if (call.arguments.length !== node.params.length + 1 || call.arguments[0].type !== "ThisExpression") return false;
    for (let i = 0; i < node.params.length; i++)
    {
        if (!forwardsParameter(node.params[i], call.arguments[i + 1])) return false;
    }

    const base = qualifiedName(member.node.object.object);
    if (base === null) return false;
    const declarations = [];
    for (const comment of node.leadingComments ?? [])
    {
        if (comment.type !== "CommentBlock" || !comment.value.startsWith("*")) continue;
        for (const match of comment.value.matchAll(/@delegates\s+([\w$]+(?:\.[\w$]+)*)#OnModified(?=\s|$)/gu))
        {
            declarations.push(match[1]);
        }
    }
    return declarations.length === 1 && declarations[0] === base;
}

/**
 * Rejects calls to retired notification bodies while retaining explicit public-root delegations.
 * @returns {object} A Babel lint plugin; it changes no syntax.
 */
export function rejectStaleNotificationCalls()
{
    return {
        visitor: {
            "MemberExpression|OptionalMemberExpression"(member)
            {
                const node = member.node;
                if (memberName(node) !== "OnModified") return;
                if (node.object.type === "Super")
                {
                    throw member.buildCodeFrameError("notification bodies must call super._OnNotifyMember, not super.OnModified");
                }
                if ((node.object.type !== "MemberExpression" && node.object.type !== "OptionalMemberExpression")
                    || memberName(node.object) !== "prototype") return;
                if (isPublicDelegation(member)) return;
                throw member.buildCodeFrameError("notification body references must use _OnNotifyMember; public OnModified delegation requires a matching @delegates one-return wrapper");
            }
        }
    };
}
