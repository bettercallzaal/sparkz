import UIKit
import Capacitor
import AuthenticationServices
import CryptoKit

// Native Sign in with Apple for the Sparkz app (ORD-1178 step 1).
//
// A small in-app plugin rather than an npm one: @capacitor-community/apple-sign-in 7.1.0
// requires capacitor-swift-pm below 8, and this app is on Capacitor 8 (CapApp-SPM pins
// 8.6.0), so Swift Package Manager cannot resolve it.
//
// The page (src/lib/native.ts) asks the server for a nonce, calls authorize({ nonce }),
// and sends the identity token back to POST /api/auth/apple/native, which checks it
// against Apple's keys. Only the stable Apple user id is used: no name or email is asked
// for. Needs the "Sign in with Apple" capability (App.entitlements) on the App ID.

@objc(SparkzAppleSignInPlugin)
public class SparkzAppleSignInPlugin: CAPPlugin, CAPBridgedPlugin, ASAuthorizationControllerDelegate,
    ASAuthorizationControllerPresentationContextProviding {
    public let identifier = "SparkzAppleSignInPlugin"
    public let jsName = "SparkzAppleSignIn"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "authorize", returnType: CAPPluginReturnPromise)
    ]

    private var pendingCall: CAPPluginCall?
    private var controller: ASAuthorizationController?

    @objc func authorize(_ call: CAPPluginCall) {
        guard let nonce = call.getString("nonce"), !nonce.isEmpty, nonce.count <= 256 else {
            call.reject("A nonce is required")
            return
        }
        DispatchQueue.main.async {
            if let previous = self.pendingCall {
                previous.reject("cancelled: replaced by a new sign-in")
            }
            let request = ASAuthorizationAppleIDProvider().createRequest()
            request.requestedScopes = []
            // Apple gets the SHA-256 of the server's nonce (hex); the token carries it back.
            let digest = SHA256.hash(data: Data(nonce.utf8))
            request.nonce = digest.map { String(format: "%02x", $0) }.joined()

            let controller = ASAuthorizationController(authorizationRequests: [request])
            controller.delegate = self
            controller.presentationContextProvider = self
            self.pendingCall = call
            self.controller = controller
            controller.performRequests()
        }
    }

    public func presentationAnchor(for controller: ASAuthorizationController) -> ASPresentationAnchor {
        return bridge?.webView?.window ?? ASPresentationAnchor()
    }

    public func authorizationController(controller: ASAuthorizationController,
                                        didCompleteWithAuthorization authorization: ASAuthorization) {
        defer { finish() }
        guard let call = pendingCall else { return }
        guard let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let data = credential.identityToken,
              let token = String(data: data, encoding: .utf8) else {
            call.reject("Apple returned no identity token")
            return
        }
        call.resolve(["identityToken": token])
    }

    public func authorizationController(controller: ASAuthorizationController, didCompleteWithError error: Error) {
        defer { finish() }
        guard let call = pendingCall else { return }
        if let authError = error as? ASAuthorizationError, authError.code == .canceled {
            call.reject("cancelled")
        } else {
            call.reject("Sign in with Apple failed")
        }
    }

    private func finish() {
        pendingCall = nil
        controller = nil
    }
}

// The app's root view controller: Capacitor's bridge plus the in-app plugins, which an
// npm package would otherwise register (SceneDelegate.swift creates this).
class SparkzBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(SparkzAppleSignInPlugin())
    }
}
