                                                            

                                                                 

export function getUnitDimension(unit          )                {
  switch (unit) {
    case 'kg':
    case 'g':
      return 'mass';
    case 'l':
    case 'ml':
      return 'volume';
    case 'u':
    case 'docena':
      return 'count';
    case 'paquete':
      return 'pack';
  }
}

export function getUnitLabel(unit          )         {
  const map                           = {
    kg: 'kg',
    g: 'g',
    l: 'L',
    ml: 'ml',
    docena: 'doc.',
    u: 'u.',
    paquete: 'paq.',
  };
  return map[unit];
}

                                   
              
                
                 
 

/**
 * Strictly converts between compatible units.
 * Never converts mass <-> volume unless the ingredient explicitly defines densityGramsPerMl.
 */
export function convertUnits(
  quantity        ,
  from          ,
  to          ,
  ingredient                                                                                             ,
)                   {
  if (!Number.isFinite(quantity) || quantity < 0) {
    return { ok: false, value: 0, error: 'La cantidad debe ser un número mayor o igual a cero.' };
  }
  if (from === to) {
    return { ok: true, value: quantity };
  }

  // Handle package conversions first via configured equivalence
  if (from === 'paquete') {
    const eqQty = ingredient?.packageEquivalentUnits;
    const eqUnit = ingredient?.packageEquivalentUnit;
    if (!eqQty || !eqUnit || eqQty <= 0) {
      return {
        ok: false,
        value: 0,
        error: 'Este ingrediente no tiene equivalencia de paquete configurada.',
      };
    }
    return convertUnits(quantity * eqQty, eqUnit, to, ingredient);
  }

  if (to === 'paquete') {
    const eqQty = ingredient?.packageEquivalentUnits;
    const eqUnit = ingredient?.packageEquivalentUnit;
    if (!eqQty || !eqUnit || eqQty <= 0) {
      return {
        ok: false,
        value: 0,
        error: 'No se puede convertir a paquetes sin configurar su equivalencia.',
      };
    }
    const inEqUnit = convertUnits(quantity, from, eqUnit, ingredient);
    if (!inEqUnit.ok) return inEqUnit;
    return { ok: true, value: inEqUnit.value / eqQty };
  }

  const fromDim = getUnitDimension(from);
  const toDim = getUnitDimension(to);

  // Same dimension conversions
  if (fromDim === 'mass' && toDim === 'mass') {
    const grams = from === 'kg' ? quantity * 1000 : quantity;
    return { ok: true, value: to === 'kg' ? grams / 1000 : grams };
  }

  if (fromDim === 'volume' && toDim === 'volume') {
    const ml = from === 'l' ? quantity * 1000 : quantity;
    return { ok: true, value: to === 'l' ? ml / 1000 : ml };
  }

  if (fromDim === 'count' && toDim === 'count') {
    const units = from === 'docena' ? quantity * 12 : quantity;
    return { ok: true, value: to === 'docena' ? units / 12 : units };
  }

  // Mass <-> Volume ONLY when explicit density is provided for this ingredient
  if (
    (fromDim === 'mass' && toDim === 'volume') ||
    (fromDim === 'volume' && toDim === 'mass')
  ) {
    const density = ingredient?.densityGramsPerMl;
    if (!density || density <= 0) {
      return {
        ok: false,
        value: 0,
        error: `No se puede convertir ${from} a ${to} sin definir una densidad específica para este ingrediente.`,
      };
    }
    if (fromDim === 'mass') {
      const grams = from === 'kg' ? quantity * 1000 : quantity;
      const ml = grams / density;
      return { ok: true, value: to === 'l' ? ml / 1000 : ml };
    } else {
      const ml = from === 'l' ? quantity * 1000 : quantity;
      const grams = ml * density;
      return { ok: true, value: to === 'kg' ? grams / 1000 : grams };
    }
  }

  return {
    ok: false,
    value: 0,
    error: `Unidades incompatibles (${from} -> ${to}).`,
  };
}

/**
 * Returns the cost per 1 base purchase unit (purchasePrice / purchaseQty).
 */
export function getIngredientUnitCost(ingredient            )         {
  if (!ingredient.purchaseQty || ingredient.purchaseQty <= 0) return 0;
  return ingredient.purchasePrice / ingredient.purchaseQty;
}

/**
 * Computes the cost of using `quantity` in `usedUnit` of an ingredient.
 */
export function computeIngredientUsageCost(
  ingredient            ,
  quantity        ,
  usedUnit          ,
)                                                {
  const conv = convertUnits(quantity, usedUnit, ingredient.unit, ingredient);
  if (!conv.ok) {
    return { cost: 0, ok: false, error: conv.error };
  }
  const unitCost = getIngredientUnitCost(ingredient);
  return { cost: roundMoney(conv.value * unitCost), ok: true };
}

export function roundMoney(value        )         {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function formatARS(amount        , currency = 'ARS')         {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (currency === 'ARS') {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(Math.round(safe));
  }
  return new Intl.NumberFormat('es-AR', {
    style: 'currency',
    currency,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function formatDateAR(isoDate         )         {
  if (!isoDate) return '—';
  const clean = isoDate.slice(0, 10);
  const parts = clean.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}
