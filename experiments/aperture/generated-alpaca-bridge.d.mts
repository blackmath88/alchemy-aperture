import type * as API from '@distilled.cloud/core/api'

export interface AlpacaEnvelopeResponse<T = unknown> {
  ClientTransactionID?: number | undefined
  ServerTransactionID?: number | undefined
  ErrorNumber?: unknown | number | undefined
  ErrorMessage?: string | undefined
  Value?: T | undefined
}

export interface DeviceNumberRequest {
  device_number: number
  ClientID?: number | undefined
  ClientTransactionID?: number | undefined
}

export interface PutConnectedRequest extends DeviceNumberRequest {
  device_type:
    | 'camera'
    | 'covercalibrator'
    | 'dome'
    | 'filterwheel'
    | 'focuser'
    | 'observingconditions'
    | 'rotator'
    | 'safetymonitor'
    | 'switch'
    | 'telescope'
    | (string & {})
  Connected: boolean
}

export interface PutFilterPositionRequest extends DeviceNumberRequest {
  Position: number
}

export interface PutNumXRequest extends DeviceNumberRequest {
  NumX: number
}

export interface PutNumYRequest extends DeviceNumberRequest {
  NumY: number
}

export interface PutStartExposureRequest extends DeviceNumberRequest {
  Duration: number
  Light: boolean
}

export interface ImageArrayResponse extends AlpacaEnvelopeResponse<ReadonlyArray<unknown>> {
  Type?: number | undefined
  Rank?: number | undefined
}

export declare const putDeviceTypeDeviceNumberConnected: API.OperationMethod<
  PutConnectedRequest,
  AlpacaEnvelopeResponse<undefined>,
  unknown,
  unknown
>
export declare const getFilterwheelDeviceNumberNames: API.OperationMethod<
  DeviceNumberRequest,
  AlpacaEnvelopeResponse<ReadonlyArray<string>>,
  unknown,
  unknown
>
export declare const putFilterwheelDeviceNumberPosition: API.OperationMethod<
  PutFilterPositionRequest,
  AlpacaEnvelopeResponse<undefined>,
  unknown,
  unknown
>
export declare const getFilterwheelDeviceNumberPosition: API.OperationMethod<
  DeviceNumberRequest,
  AlpacaEnvelopeResponse<number>,
  unknown,
  unknown
>
export declare const putCameraDeviceNumberNumx: API.OperationMethod<
  PutNumXRequest,
  AlpacaEnvelopeResponse<undefined>,
  unknown,
  unknown
>
export declare const putCameraDeviceNumberNumy: API.OperationMethod<
  PutNumYRequest,
  AlpacaEnvelopeResponse<undefined>,
  unknown,
  unknown
>
export declare const getCameraDeviceNumberMaxadu: API.OperationMethod<
  DeviceNumberRequest,
  AlpacaEnvelopeResponse<number>,
  unknown,
  unknown
>
export declare const putCameraDeviceNumberStartexposure: API.OperationMethod<
  PutStartExposureRequest,
  AlpacaEnvelopeResponse<undefined>,
  unknown,
  unknown
>
export declare const getCameraDeviceNumberImageready: API.OperationMethod<
  DeviceNumberRequest,
  AlpacaEnvelopeResponse<boolean>,
  unknown,
  unknown
>
export declare const getCameraDeviceNumberLastexposurestarttime: API.OperationMethod<
  DeviceNumberRequest,
  AlpacaEnvelopeResponse<string>,
  unknown,
  unknown
>
export declare const getCameraDeviceNumberLastexposureduration: API.OperationMethod<
  DeviceNumberRequest,
  AlpacaEnvelopeResponse<number>,
  unknown,
  unknown
>
export declare const getCameraDeviceNumberImagearray: API.OperationMethod<
  DeviceNumberRequest,
  ImageArrayResponse,
  unknown,
  unknown
>
