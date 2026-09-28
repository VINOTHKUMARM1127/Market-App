module.exports = {
  expo: {
    name: "Doorly Provider",
    slug: "provider",
    scheme: "doorlyprovider",
    version: "1.0.0",
    orientation: "portrait",
    icon: "./assets/icon.png",
    userInterfaceStyle: "light",
    ios: {
      supportsTablet: true,
      bundleIdentifier: "com.doorly.provider",
      infoPlist: {
        NSLocationWhenInUseUsageDescription: "We need your location to set your shop address.",
        NSLocationAlwaysAndWhenInUseUsageDescription: "We need your location to set your shop address.",
        NSLocationAlwaysUsageDescription: "We need your location to set your shop address."
      }
    },
    android: {
      package: "com.doorly.provider",
      adaptiveIcon: {
        backgroundColor: "#0d0f17"
      },
      permissions: [
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_COARSE_LOCATION",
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
          "locationAlwaysAndWhenInUsePermission": "Allow Doorly Provider to use your location for setting your shop address.",
          "isAndroidBackgroundLocationEnabled": false
        }
      ],
      [
        "expo-image-picker",
        {
          "photosPermission": "Allow Doorly Provider to access your photos for document upload.",
          "cameraPermission": "Allow Doorly Provider to access your camera for document upload."
        }
      ],
      "expo-secure-store",
      "expo-web-browser"
    ],
    extra: {
      eas: {
        projectId: "efb8424e-c02a-458b-a5a5-ea2ead9588d6"
      }
    }
  }
};
