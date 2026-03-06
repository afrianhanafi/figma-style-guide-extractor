export async function resolveVariableAlias(
  alias: VariableAlias
): Promise<{ name: string; collectionName: string } | null> {
  try {
    const variable = await figma.variables.getVariableByIdAsync(alias.id);
    if (!variable) return null;

    const collection = await figma.variables.getVariableCollectionByIdAsync(
      variable.variableCollectionId
    );

    return {
      name: variable.name,
      collectionName: collection?.name ?? 'Unknown',
    };
  } catch {
    return null;
  }
}
