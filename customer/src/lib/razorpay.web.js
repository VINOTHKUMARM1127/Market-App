// src/lib/razorpay.web.js
export default {
  open: (options) => {
    return new Promise((resolve, reject) => {
      if (typeof window === 'undefined') {
        return reject(new Error('Razorpay is only available in the browser'));
      }

      // Check if already loaded
      if (window.Razorpay) {
        initCheckout(window.Razorpay, options, resolve, reject);
        return;
      }

      // Load script dynamically
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => {
        if (!window.Razorpay) {
          reject(new Error('Razorpay SDK failed to load.'));
          return;
        }
        initCheckout(window.Razorpay, options, resolve, reject);
      };
      script.onerror = () => {
        reject(new Error('Could not load Razorpay SDK. Please check your connection.'));
      };
      document.body.appendChild(script);
    });
  }
};

function initCheckout(Razorpay, options, resolve, reject) {
  // Map native options to web options where needed
  const rzpOptions = {
    ...options,
    handler: function (response) {
      // The native wrapper returns razorpay_payment_id, razorpay_order_id, razorpay_signature
      resolve({
        razorpay_payment_id: response.razorpay_payment_id,
        razorpay_order_id: response.razorpay_order_id,
        razorpay_signature: response.razorpay_signature,
      });
    },
  };

  // Add modal closure handler to reject promise if user closes the modal
  rzpOptions.modal = rzpOptions.modal || {};
  rzpOptions.modal.ondismiss = function () {
    reject({
      error: {
        code: 'BAD_REQUEST_ERROR',
        description: 'Payment cancelled by user'
      }
    });
  };

  try {
    const rzp = new Razorpay(rzpOptions);
    rzp.on('payment.failed', function (response) {
      reject({
        error: response.error
      });
    });
    rzp.open();
  } catch (err) {
    reject(err);
  }
}
