import supabase from './supabase';

/**
 * Check if an assignment's status matches what we expected after a timeout.
 * @param {string} assignmentId
 * @param {string} expectedStatus - The status we were trying to set
 * @returns {Promise<{succeeded: boolean, currentStatus: string|null}>}
 */
export async function reconcileAssignmentStatus(assignmentId, expectedStatus) {
  try {
    const { data, error } = await supabase
      .from('delivery_assignments')
      .select('status')
      .eq('id', assignmentId)
      .single();

    if (error || !data) {
      return { succeeded: false, currentStatus: null };
    }

    // If status matches or has progressed past what we set, it succeeded
    const statusOrder = ['assigned', 'picked_up', 'in_transit', 'delivered'];
    const expectedIdx = statusOrder.indexOf(expectedStatus);
    const currentIdx = statusOrder.indexOf(data.status);

    return {
      succeeded: currentIdx >= expectedIdx,
      currentStatus: data.status,
    };
  } catch {
    return { succeeded: false, currentStatus: null };
  }
}

/**
 * Check if an order was accepted by this partner after a timeout.
 * @param {string} orderId
 * @param {string} partnerId
 * @returns {Promise<{succeeded: boolean, assignmentId: string|null}>}
 */
export async function reconcileAcceptOrder(orderId, partnerId) {
  try {
    const { data, error } = await supabase
      .from('delivery_assignments')
      .select('id, status')
      .eq('order_id', orderId)
      .eq('partner_id', partnerId)
      .limit(1)
      .maybeSingle();

    if (error || !data) {
      return { succeeded: false, assignmentId: null };
    }

    return { succeeded: true, assignmentId: data.id };
  } catch {
    return { succeeded: false, assignmentId: null };
  }
}

/**
 * Check if a delivery was completed after an OTP timeout.
 * @param {string} assignmentId
 * @returns {Promise<{succeeded: boolean}>}
 */
export async function reconcileDeliveryConfirm(assignmentId) {
  try {
    const { data, error } = await supabase
      .from('delivery_assignments')
      .select('status')
      .eq('id', assignmentId)
      .single();

    if (error || !data) {
      return { succeeded: false };
    }

    return { succeeded: data.status === 'delivered' };
  } catch {
    return { succeeded: false };
  }
}
