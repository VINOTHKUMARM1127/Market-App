module.exports = {
  expo: {
    name: "Doorly Delivery",
    slug: "delivery",
    scheme: "doorlydelivery",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.doorly.delivery",
      infoPlist: {
        NSLocationWhenInUseUsageDescription: "We need your location to show nearby delivery orders.",
        NSLocationAlwaysAndWhenInUseUsageDescription: "We need your location to track deliveries in the background.",
        NSLocationAlwaysUsageDescription: "We need your location to track deliveries in the background."
      }
    },
    android: {
      package: "com.doorly.delivery",
      adaptiveIcon: {
        backgroundColor: "#0d0f17"
      },
      permissions: [
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.ACCESS_BACKGROUND_LOCATION",
        "android.permission.FOREGROUND_SERVICE",
        "android.permission.FOREGROUND_SERVICE_LOCATION",
        "android.permission.CAMERA"
      ]
    },
    web: {
      favicon: "./assets/favicon.png"
    },
    plugins: [
      [
        "expo-location",
        {
          "locationAlwaysAndWhenInUsePermission": "Allow Doorly Delivery to use your location for delivery tracking.",
          "isAndroidBackgroundLocationEnabled": true
        }
      ],
      [
        "expo-image-picker",
        {
          "photosPermission": "Allow Doorly Delivery to access your photos for document upload.",
          "cameraPermission": "Allow Doorly Delivery to access your camera for document upload."
        }
      ],
      "expo-secure-store",
      "expo-web-browser"
    ],
    extra: {
      eas: {
        projectId: "24c813ef-8ba9-4a23-ba9a-9729c5c0c96f"
      }
    }
  }
};
