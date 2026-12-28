             
             
        
         
           
                
                         
import {
  computeIngredientUsageCost,
  convertUnits,
  getIngredientUnitCost,
  roundMoney,
} from './units.js';

                                      
                          
                         
                               
                    
                    
                       
                        
                    
                         
                                 
                          
                            
                     
 

                                          
                          
                        
                        
                          
                    
                          
                  
                    
                        
                       
                                                               
                                                                            
                                                
                            
                                                            
                           
 

                                           
                 
                   
                               
                      
                             
                             
                          
                           
                    
                                 
                          
                            
                        
 

/**
 * Deterministic Pricing Engine strictly distinguishing Margin vs Markup
 * and validating division by zero, negative values, and impossible margins.
 */
export function calculatePricing(input                         )                           {
  const errors           = [];
  const numericFields                          = [
    ['Ingredientes', input.ingredientsCost],
    ['Materiales', input.materialsCost],
    ['Packaging', input.packagingCost],
    ['Decoraciones', input.decorationsCost],
    ['Mano de obra', input.laborCost],
    ['Electricidad', input.electricityCost],
    ['Gas', input.gasCost],
    ['Agua', input.waterCost],
    ['Transporte', input.transportCost],
    ['Gastos indirectos', input.overheadCost],
    ['Merma (%)', input.wastePercent],
    ['Comisión de cobro (%)', input.paymentFeePercent],
    ['Impuestos (%)', input.taxPercent],
  ];

  for (const [label, val] of numericFields) {
    if (!Number.isFinite(val) || val < 0) {
      errors.push(`${label} no puede ser negativo ni inválido.`);
    }
  }

  const feeDec = Math.max(0, input.paymentFeePercent) / 100;
  const taxDec = Math.max(0, input.taxPercent) / 100;
  const targetDec = input.targetPercent / 100;

  if (input.mode === 'margin') {
    if (input.targetPercent < 0 || input.targetPercent >= 100) {
      errors.push('El margen deseado debe ser mayor o igual a 0% y menor al 100%.');
    }
    if (targetDec + feeDec + taxDec >= 1) {
      errors.push(
        'La suma de margen deseado + comisiones + impuestos alcanza o supera el 100%, lo que impide calcular un precio válido.',
      );
    }
  } else {
    if (input.targetPercent < 0) {
      errors.push('El recargo sobre el costo no puede ser negativo.');
    }
    if (feeDec + taxDec >= 1) {
      errors.push('La suma de comisiones e impuestos no puede alcanzar el 100%.');
    }
  }

  const rawMaterials = Math.max(0, input.ingredientsCost) + Math.max(0, input.decorationsCost);
  const wasteAmount = roundMoney(rawMaterials * (Math.max(0, input.wastePercent) / 100));
  const directProductionCost = roundMoney(
    Math.max(0, input.ingredientsCost) +
      Math.max(0, input.materialsCost) +
      Math.max(0, input.packagingCost) +
      Math.max(0, input.decorationsCost) +
      Math.max(0, input.laborCost) +
      Math.max(0, input.electricityCost) +
      Math.max(0, input.gasCost) +
      Math.max(0, input.waterCost) +
      Math.max(0, input.transportCost) +
      Math.max(0, input.overheadCost),
  );
  const baseCostBeforeFees = roundMoney(directProductionCost + wasteAmount);

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      directProductionCost,
      wasteAmount,
      baseCostBeforeFees,
      suggestedSalePrice: 0,
      activeSalePrice: 0,
      paymentFeeAmount: 0,
      taxAmount: 0,
      totalCostIncludingFees: baseCostBeforeFees,
      estimatedProfit: 0,
      realMarginPercent: 0,
      markupPercent: 0,
    };
  }

  let suggestedSalePrice = 0;
  if (input.mode === 'margin') {
    // Precio con margen = costo base / (1 - margen - comision - impuesto)
    const denom = 1 - targetDec - feeDec - taxDec;
    suggestedSalePrice = denom > 0 ? roundMoney(baseCostBeforeFees / denom) : 0;
  } else {
    // Precio con recargo = costo base * (1 + recargo), cubriendo comisiones/impuestos si aplican
    const beforeFeesPrice = baseCostBeforeFees * (1 + targetDec);
    const feeDenom = 1 - feeDec - taxDec;
    suggestedSalePrice = feeDenom > 0 ? roundMoney(beforeFeesPrice / feeDenom) : roundMoney(beforeFeesPrice);
  }

  const activeSalePrice =
    input.customSalePrice !== undefined && input.customSalePrice > 0
      ? roundMoney(input.customSalePrice)
      : suggestedSalePrice;

  const paymentFeeAmount = roundMoney(activeSalePrice * feeDec);
  const taxAmount = roundMoney(activeSalePrice * taxDec);
  const totalCostIncludingFees = roundMoney(baseCostBeforeFees + paymentFeeAmount + taxAmount);
  const estimatedProfit = roundMoney(activeSalePrice - totalCostIncludingFees);
  const realMarginPercent =
    activeSalePrice > 0 ? roundMoney((estimatedProfit / activeSalePrice) * 100) : 0;
  const markupPercent =
    baseCostBeforeFees > 0 ? roundMoney((estimatedProfit / baseCostBeforeFees) * 100) : 0;

  return {
    valid: true,
    errors: [],
    directProductionCost,
    wasteAmount,
    baseCostBeforeFees,
    suggestedSalePrice,
    activeSalePrice,
    paymentFeeAmount,
    taxAmount,
    totalCostIncludingFees,
    estimatedProfit,
    realMarginPercent,
    markupPercent,
  };
}

/**
 * Recursively computes recipe cost including sub-recipes while preventing cycles
 * and avoiding double counting of labor/overhead.
 */
export function calculateRecipeCost(
  recipe        ,
  allRecipes          ,
  allIngredients              ,
  hourlyRate        ,
  visitedIds = new Set        (),
)                      {
  const warnings           = [];
  const nextVisited = new Set(visitedIds);
  nextVisited.add(recipe.id);

  let ingredientsCost = 0;
  for (const line of recipe.ingredients) {
    const ing = allIngredients.find((i) => i.id === line.ingredientId && !i.deletedAt);
    if (!ing) {
      warnings.push(`Ingrediente no encontrado (${line.ingredientId}).`);
      continue;
    }
    const res = computeIngredientUsageCost(ing, line.quantity, line.unit);
    if (!res.ok && res.error) {
      warnings.push(`${ing.name}: ${res.error}`);
    } else {
      ingredientsCost += res.cost;
    }
  }

  let subRecipesCost = 0;
  for (const subLine of recipe.subRecipes) {
    if (nextVisited.has(subLine.subRecipeId)) {
      warnings.push('Se detectó una referencia circular en subrecetas y se omitió para evitar duplicación.');
      continue;
    }
    const subRecipe = allRecipes.find((r) => r.id === subLine.subRecipeId && !r.deletedAt);
    if (!subRecipe) continue;
    const subBreakdown = calculateRecipeCost(
      subRecipe,
      allRecipes,
      allIngredients,
      hourlyRate,
      nextVisited,
    );
    // Avoid double-counting indirect overhead & packaging from sub-recipes; consolidate raw materials + waste + sub-recipe direct prep
    const subConsolidatable =
      subBreakdown.rawMaterialsSubtotal + subBreakdown.wasteCost;
    subRecipesCost += subConsolidatable * Math.max(0, subLine.multiplier);
    if (subBreakdown.warnings.length > 0) {
      warnings.push(...subBreakdown.warnings.map((w) => `[${subRecipe.name}] ${w}`));
    }
  }

  const rawMaterialsSubtotal = roundMoney(ingredientsCost + subRecipesCost);
  const wasteCost = roundMoney(rawMaterialsSubtotal * (Math.max(0, recipe.wastePercent) / 100));
  const laborCost = roundMoney((Math.max(0, recipe.laborMinutes) / 60) * Math.max(0, hourlyRate));
  const overheadCost = roundMoney(Math.max(0, recipe.overheadAmount));
  const packagingCost = roundMoney(Math.max(0, recipe.packagingAmount));
  const totalCost = roundMoney(
    rawMaterialsSubtotal + wasteCost + laborCost + overheadCost + packagingCost,
  );

  const servings = Math.max(1, recipe.servings || 1);
  const costPerServing = roundMoney(totalCost / servings);

  const marginDec = Math.min(0.95, Math.max(0, (recipe.targetMarginPercent || 0) / 100));
  const suggestedPriceByMargin =
    marginDec < 1 ? roundMoney(totalCost / (1 - marginDec)) : totalCost;
  const estimatedProfit = roundMoney(suggestedPriceByMargin - totalCost);
  const realMarginPercent =
    suggestedPriceByMargin > 0
      ? roundMoney((estimatedProfit / suggestedPriceByMargin) * 100)
      : 0;

  return {
    ingredientsCost: roundMoney(ingredientsCost),
    subRecipesCost: roundMoney(subRecipesCost),
    rawMaterialsSubtotal,
    wasteCost,
    laborCost,
    overheadCost,
    packagingCost,
    totalCost,
    costPerServing,
    suggestedPriceByMargin,
    estimatedProfit,
    realMarginPercent,
    warnings,
  };
}

/**
 * Flattens all raw ingredient requirements of a recipe (including nested sub-recipes)
 * into each ingredient's native stock unit.
 */
export function flattenRecipeIngredients(
  recipe        ,
  multiplier        ,
  allRecipes          ,
  allIngredients              ,
  visited = new Set        (),
)                      {
  const acc = new Map                ();
  if (visited.has(recipe.id)) return acc;
  const nextVisited = new Set(visited);
  nextVisited.add(recipe.id);

  for (const line of recipe.ingredients) {
    const ing = allIngredients.find((i) => i.id === line.ingredientId && !i.deletedAt);
    if (!ing) continue;
    const conv = convertUnits(line.quantity * multiplier, line.unit, ing.unit, ing);
    if (conv.ok) {
      acc.set(ing.id, (acc.get(ing.id) ?? 0) + conv.value);
    }
  }

  for (const sub of recipe.subRecipes) {
    const subRecipe = allRecipes.find((r) => r.id === sub.subRecipeId && !r.deletedAt);
    if (!subRecipe) continue;
    const subMap = flattenRecipeIngredients(
      subRecipe,
      sub.multiplier * multiplier,
      allRecipes,
      allIngredients,
      nextVisited,
    );
    for (const [ingId, qty] of subMap.entries()) {
      acc.set(ingId, (acc.get(ingId) ?? 0) + qty);
    }
  }

  return acc;
}

                                   
                       
                         
                   
                     
                       
                      
                      
                     
                 
                     
                             
                        
                                
 

/**
 * Smart Shopping List Consolidator:
 * 1. Queries active/confirmed orders in date range
 * 2. Resolves recipes & nested sub-recipes
 * 3. Deducts usable stock without double-counting reserved quantities for these orders
 * 4. Rounds up to commercial purchase presentations
 */
export function buildSmartShoppingList(
  data               ,
  fromDate        ,
  toDate        ,
)   
                            
                               
                          
  {
  const activeStatuses = new Set([
    'confirmado',
    'pendiente_sena',
    'por_preparar',
    'en_produccion',
    'en_decoracion',
  ]);

  const ordersIncluded = data.orders.filter(
    (o) =>
      !o.deletedAt &&
      activeStatuses.has(o.status) &&
      !o.stockConsumedApplied &&
      o.deliveryDate >= fromDate &&
      o.deliveryDate <= toDate,
  );

  const requiredMap = new Map                                                                          ();

  for (const order of ordersIncluded) {
    for (const item of order.items) {
      if (!item.recipeId) continue;
      const recipe = data.recipes.find((r) => r.id === item.recipeId && !r.deletedAt);
      if (!recipe) continue;
      const flat = flattenRecipeIngredients(recipe, item.quantity, data.recipes, data.ingredients);
      for (const [ingId, qty] of flat.entries()) {
        const entry = requiredMap.get(ingId) ?? { qty: 0, orderNums: new Set        (), alreadyReserved: 0 };
        entry.qty += qty;
        entry.orderNums.add(order.number);
        if (order.stockReservedApplied) {
          entry.alreadyReserved += qty;
        }
        requiredMap.set(ingId, entry);
      }
    }
  }

  const items                     = [];
  for (const [ingId, req] of requiredMap.entries()) {
    const ing = data.ingredients.find((i) => i.id === ingId && !i.deletedAt);
    if (!ing) continue;
    // Free stock = stockAvailable - (other orders' reserved stock)
    const otherReserved = Math.max(0, ing.stockReserved - req.alreadyReserved);
    const stockUsable = Math.max(0, ing.stockAvailable - otherReserved);
    const missingQty = Math.max(0, req.qty - stockUsable);

    if (missingQty <= 0.0001) continue;

    const packSize = ing.purchaseQty > 0 ? ing.purchaseQty : 1;
    const packsToBuy = Math.ceil(missingQty / packSize);
    const estimatedCost = roundMoney(packsToBuy * ing.purchasePrice);
    const supplier = data.suppliers.find((s) => s.id === ing.supplierId);

    items.push({
      ingredientId: ing.id,
      ingredientName: ing.name,
      category: ing.category,
      supplierId: ing.supplierId,
      supplierName: supplier?.name ?? 'Sin proveedor',
      requiredQty: roundMoney(req.qty),
      stockUsable: roundMoney(stockUsable),
      missingQty: roundMoney(missingQty),
      unit: ing.unit,
      packsToBuy,
      purchaseQtyPerPack: packSize,
      estimatedCost,
      relatedOrderNumbers: Array.from(req.orderNums),
    });
  }

  items.sort((a, b) => a.supplierName.localeCompare(b.supplierName) || b.estimatedCost - a.estimatedCost);
  const totalEstimatedBudget = roundMoney(items.reduce((sum, i) => sum + i.estimatedCost, 0));
  return { items, totalEstimatedBudget, ordersIncluded };
}

                                           
                         
                         
                        
                             
                                  
                                                                           
                                    
                              
                          
                               
                      
                         
                             
                                    
                                    
                             
                             
                                                                                                                   
                                                                                                                           
                                                                                                                                                                               
 

/**
 * Deterministic Financial Summary Engine.
 * Strictly separates:
 * - Confirmed sales vs Delivered sales vs Collected cash vs Receivables (never counts deposit + total twice)
 * - Operating expenses vs Inventory purchases (avoids double-counting stock purchase + recipe consumption)
 */
export function computeFinancialSummary(
  data               ,
  fromDate         ,
  toDate         ,
)                           {
  const inRange = (d        ) => {
    if (fromDate && d < fromDate) return false;
    if (toDate && d > toDate) return false;
    return true;
  };

  const activeOrders = data.orders.filter(
    (o) => !o.deletedAt && o.status !== 'cancelado' && inRange(o.deliveryDate),
  );

  const confirmedSales = roundMoney(activeOrders.reduce((s, o) => s + o.totalAmount, 0));
  const deliveredSales = roundMoney(
    activeOrders.filter((o) => o.status === 'entregado').reduce((s, o) => s + o.totalAmount, 0),
  );
  const estimatedProductionCost = roundMoney(activeOrders.reduce((s, o) => s + o.internalCost, 0));

  // Payments linked to orders in range (or by payment date in range)
  const paymentsInPeriod = data.payments.filter((p) => inRange(p.date));
  const collectedCash = roundMoney(paymentsInPeriod.reduce((s, p) => s + p.amount, 0));

  // Total paid per order across all time to compute true pending balance
  const paidByOrder = new Map                ();
  for (const p of data.payments) {
    paidByOrder.set(p.orderId, (paidByOrder.get(p.orderId) ?? 0) + p.amount);
  }

  let pendingReceivables = 0;
  for (const o of data.orders) {
    if (o.deletedAt || o.status === 'cancelado') continue;
    const paid = paidByOrder.get(o.id) ?? 0;
    pendingReceivables += Math.max(0, o.totalAmount - paid);
  }
  pendingReceivables = roundMoney(pendingReceivables);

  const expensesInPeriod = data.expenses.filter((e) => !e.deletedAt && inRange(e.date));
  // Operating expenses exclude compra_insumos (already accounted in production cost) & retiro_personal
  const operatingExpenses = roundMoney(
    expensesInPeriod
      .filter((e) => e.category === 'gasto_fijo' || e.category === 'gasto_variable')
      .reduce((s, e) => s + e.amount, 0),
  );
  const inventoryPurchasesCashOut = roundMoney(
    expensesInPeriod
      .filter((e) => e.category === 'compra_insumos')
      .reduce((s, e) => s + e.amount, 0),
  );
  const personalWithdrawals = roundMoney(
    expensesInPeriod
      .filter((e) => e.category === 'retiro_personal')
      .reduce((s, e) => s + e.amount, 0),
  );
  const allCashOut = roundMoney(expensesInPeriod.reduce((s, e) => s + e.amount, 0));

  const estimatedProfit = roundMoney(confirmedSales - estimatedProductionCost - operatingExpenses);
  const profitabilityPercent =
    confirmedSales > 0 ? roundMoney((estimatedProfit / confirmedSales) * 100) : 0;
  const cashFlowNet = roundMoney(collectedCash - allCashOut);

  // Break-even point = Fixed Costs / Average Contribution Margin Ratio
  const fixedCosts =
    expensesInPeriod
      .filter((e) => e.category === 'gasto_fijo')
      .reduce((s, e) => s + e.amount, 0) || data.settings.monthlyFixedCostsTarget;
  const contributionRatio =
    confirmedSales > 0 ? Math.max(0.15, (confirmedSales - estimatedProductionCost) / confirmedSales) : 0.45;
  const breakEvenSales = roundMoney(fixedCosts / contributionRatio);

  const activeIngredients = data.ingredients.filter((i) => !i.deletedAt);
  const inventoryValuation = roundMoney(
    activeIngredients.reduce((s, i) => s + i.stockAvailable * getIngredientUnitCost(i), 0),
  );
  const lowStockIngredients = activeIngredients.filter((i) => i.stockAvailable <= i.stockMin);

  const today = new Date().toISOString().slice(0, 10);
  const plus14 = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
  const expiringIngredients = activeIngredients.filter(
    (i) => i.expirationDate && i.expirationDate >= today && i.expirationDate <= plus14,
  );

  // Top products
  const prodMap = new Map                                                                        ();
  for (const o of data.orders) {
    if (o.deletedAt || o.status === 'cancelado') continue;
    for (const item of o.items) {
      const cur = prodMap.get(item.name) ?? { name: item.name, revenue: 0, cost: 0, units: 0 };
      cur.revenue += item.unitPrice * item.quantity;
      cur.cost += item.unitCostSnapshot * item.quantity;
      cur.units += item.quantity;
      prodMap.set(item.name, cur);
    }
  }
  const topProductsByRevenue = Array.from(prodMap.values())
    .map((p) => {
      const profit = roundMoney(p.revenue - p.cost);
      const marginPct = p.revenue > 0 ? roundMoney((profit / p.revenue) * 100) : 0;
      return { name: p.name, revenue: roundMoney(p.revenue), profit, marginPct, units: p.units };
    })
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  // Top customers
  const custMap = new Map                                                                                                    ();
  for (const o of data.orders) {
    if (o.deletedAt || o.status === 'cancelado') continue;
    const paid = paidByOrder.get(o.id) ?? 0;
    const bal = Math.max(0, o.totalAmount - paid);
    const cur = custMap.get(o.customerId) ?? {
      id: o.customerId,
      name: o.customerName,
      revenue: 0,
      ordersCount: 0,
      pendingBalance: 0,
    };
    cur.revenue += o.totalAmount;
    cur.ordersCount += 1;
    cur.pendingBalance += bal;
    custMap.set(o.customerId, cur);
  }
  const topCustomersByRevenue = Array.from(custMap.values())
    .map((c) => ({
      ...c,
      revenue: roundMoney(c.revenue),
      pendingBalance: roundMoney(c.pendingBalance),
    }))
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 8);

  // Margin Protection Traffic Light (Innovative Feature #1)
  const marginAlerts                                           = [];
  for (const prod of data.products) {
    if (!prod.recipeId) continue;
    const recipe = data.recipes.find((r) => r.id === prod.recipeId && !r.deletedAt);
    if (!recipe) continue;
    const br = calculateRecipeCost(recipe, data.recipes, data.ingredients, data.settings.hourlyRate);
    const realMargin = prod.price > 0 ? roundMoney(((prod.price - br.totalCost) / prod.price) * 100) : 0;
    if (realMargin < recipe.targetMarginPercent - 3) {
      const rawRecommended = br.suggestedPriceByMargin;
      // Psychological rounding to nearest 500 ARS
      const recommendedPrice = Math.ceil(rawRecommended / 500) * 500;
      marginAlerts.push({
        recipeId: recipe.id,
        recipeName: prod.name,
        currentCost: br.totalCost,
        currentPrice: prod.price,
        realMargin,
        targetMargin: recipe.targetMarginPercent,
        recommendedPrice,
      });
    }
  }

  return {
    confirmedSales,
    deliveredSales,
    collectedCash,
    pendingReceivables,
    estimatedProductionCost,
    operatingExpenses,
    inventoryPurchasesCashOut,
    personalWithdrawals,
    estimatedProfit,
    profitabilityPercent,
    cashFlowNet,
    breakEvenSales,
    inventoryValuation,
    lowStockIngredients,
    expiringIngredients,
    pendingQuotesCount: data.quotes.filter(
      (q) => !q.deletedAt && (q.status === 'pendiente' || q.status === 'enviado'),
    ).length,
    pendingOrdersCount: data.orders.filter(
      (o) => !o.deletedAt && o.status !== 'entregado' && o.status !== 'cancelado',
    ).length,
    topProductsByRevenue,
    topCustomersByRevenue,
    marginAlerts,
  };
}

/**
 * Builds the strictly verified deterministic snapshot passed to Dulce IA
 * so Gemini never invents numbers.
 */
export function buildDeterministicAIContext(data               ) {
  const today = new Date();
  const y = today.getFullYear();
  const m = String(today.getMonth() + 1).padStart(2, '0');
  const monthStart = `${y}-${m}-01`;
  const monthEnd = `${y}-${m}-31`;
  const next7End = new Date(today.getTime() + 7 * 86400000).toISOString().slice(0, 10);
  const todayStr = today.toISOString().slice(0, 10);

  const monthSummary = computeFinancialSummary(data, monthStart, monthEnd);
  const allTimeSummary = computeFinancialSummary(data);
  const weekendShopping = buildSmartShoppingList(data, todayStr, next7End);

  const paidByOrder = new Map                ();
  for (const p of data.payments) {
    paidByOrder.set(p.orderId, (paidByOrder.get(p.orderId) ?? 0) + p.amount);
  }

  const pendingPaymentOrders = data.orders
    .filter((o) => !o.deletedAt && o.status !== 'cancelado')
    .map((o) => ({
      numero: o.number,
      cliente: o.customerName,
      entrega: o.deliveryDate,
      total: o.totalAmount,
      cobrado: paidByOrder.get(o.id) ?? 0,
      saldoPendiente: Math.max(0, o.totalAmount - (paidByOrder.get(o.id) ?? 0)),
      estado: o.status,
    }))
    .filter((o) => o.saldoPendiente > 0);

  const upcomingOrders = data.orders
    .filter((o) => !o.deletedAt && o.status !== 'cancelado' && o.status !== 'entregado' && o.deliveryDate >= todayStr)
    .sort((a, b) => a.deliveryDate.localeCompare(b.deliveryDate))
    .slice(0, 10)
    .map((o) => ({
      numero: o.number,
      cliente: o.customerName,
      fechaEntrega: o.deliveryDate,
      hora: o.deliveryTime,
      estado: o.status,
      productos: o.items.map((i) => `${i.quantity}x ${i.name}`).join(', '),
      total: o.totalAmount,
    }));

  return {
    emprendimiento: data.settings.businessName,
    duena: data.settings.ownerName,
    moneda: data.settings.currency,
    valorHoraTrabajo: data.settings.hourlyRate,
    margenPredeterminadoPct: data.settings.defaultMarginPercent,
    fechaHoy: todayStr,
    resumenMesActual: {
      ventasConfirmadas: monthSummary.confirmedSales,
      cobradoEfectivo: monthSummary.collectedCash,
      gastosOperativos: monthSummary.operatingExpenses,
      costoProduccionEstimado: monthSummary.estimatedProductionCost,
      gananciaEstimada: monthSummary.estimatedProfit,
      rentabilidadPct: monthSummary.profitabilityPercent,
      puntoEquilibrio: monthSummary.breakEvenSales,
      metaMensual: data.settings.monthlySalesGoal,
    },
    resumenGeneral: {
      saldoTotalPorCobrar: allTimeSummary.pendingReceivables,
      pedidosPendientes: allTimeSummary.pendingOrdersCount,
      presupuestosPendientes: allTimeSummary.pendingQuotesCount,
      valorizacionInventario: allTimeSummary.inventoryValuation,
    },
    productosMasRentables: allTimeSummary.topProductsByRevenue
      .slice()
      .sort((a, b) => b.profit - a.profit)
      .slice(0, 5),
    alertasMargenBajo: allTimeSummary.marginAlerts,
    ingredientesStockBajo: allTimeSummary.lowStockIngredients.map((i) => ({
      nombre: i.name,
      stockActual: i.stockAvailable,
      stockMinimo: i.stockMin,
      unidad: i.unit,
    })),
    pedidosConSaldoPendiente: pendingPaymentOrders.slice(0, 10),
    proximosPedidosSemana: upcomingOrders,
    listaComprasProximos7Dias: {
      presupuestoEstimado: weekendShopping.totalEstimatedBudget,
      cantidadPedidosAnalizados: weekendShopping.ordersIncluded.length,
      faltantes: weekendShopping.items.slice(0, 15).map((i) => ({
        ingrediente: i.ingredientName,
        faltante: `${i.missingQty} ${i.unit}`,
        comprarPresentaciones: `${i.packsToBuy} x ${i.purchaseQtyPerPack} ${i.unit}`,
        costoEstimado: i.estimatedCost,
        proveedor: i.supplierName,
      })),
    },
    referenciaCatalogoPrecios: data.products.slice(0, 10).map((p) => ({
      nombre: p.name,
      porciones: p.servingsLabel,
      precioActual: p.price,
    })),
  };
}

/**
 * Backward production scheduler: calculates suggested baking, cooling, filling,
 * and decoration milestones before delivery date/time.
 */
export function computeBackwardSchedule(
  deliveryDate        ,
  deliveryTime        ,
  prepMinutes        ,
  bakeMinutes        ,
  coolingMinutes        ,
  decorMinutes        ,
)                                                                         {
  const base = new Date(`${deliveryDate}T${deliveryTime || '12:00'}:00`);
  if (Number.isNaN(base.getTime())) return [];

  const fmt = (d      ) =>
    `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(
      d.getHours(),
    ).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')} hs`;

  const decorStart = new Date(base.getTime() - (decorMinutes + 60) * 60000);
  const coolStart = new Date(decorStart.getTime() - Math.max(120, coolingMinutes) * 60000);
  const bakeStart = new Date(coolStart.getTime() - (prepMinutes + bakeMinutes) * 60000);
  const shopStart = new Date(bakeStart.getTime() - 24 * 3600000);

  return [
    { stage: 'Compra y control de insumos', suggestedDate: fmt(shopStart), durationLabel: '24 h antes' },
    { stage: 'Preparación y horneado', suggestedDate: fmt(bakeStart), durationLabel: `${prepMinutes + bakeMinutes} min` },
    { stage: 'Enfriamiento y asentado en frío', suggestedDate: fmt(coolStart), durationLabel: `${Math.max(120, coolingMinutes)} min` },
    { stage: 'Decoración, packaging y control final', suggestedDate: fmt(decorStart), durationLabel: `${decorMinutes} min` },
    { stage: 'Entrega / Retiro del pedido', suggestedDate: fmt(base), durationLabel: 'Puntual' },
  ];
}
